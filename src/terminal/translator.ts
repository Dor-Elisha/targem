import type { EngineDeps, Library, RunStore } from "@/engine/ports";
import type { RunEvent, StepName, StopReason } from "@/engine/types";
import { isMovie, isSameVideo, type Episode, type Video } from "@/engine/video";
import { readProgress } from "@/lib/progress";
import type { Kv } from "@/providers/storage/kv";
import { Access } from "@/server/access";
import { runToEnd } from "@/server/launch";
import { pause } from "@/server/local";
import { RunManager, type Runs } from "@/server/run-manager";
import { clean } from "./clean";

export type Outcome =
  | { kind: "translated" | "already"; srt: string }
  | { kind: "failed"; reason: StopReason; message: string };

type TranslatorOptions = {
  /** Called for every slice, because each one has a deadline of its own. */
  createDeps: () => EngineDeps;
  runs: RunStore;
  library: Pick<Library, "read">;
  kv: Kv;
  pollMs?: number;
};

const STEP_TEXT: Record<StepName, string> = {
  locate: "Finding subtitles",
  analyze: "Reading the episode",
  translate: "Translating",
  review: "Reviewing",
  check: "Checking the file",
  publish: "Saving",
};

/** A run that goes on keeps its source file. After these reasons that would only fail again. */
const NEEDS_ANOTHER_FILE = new Set<StopReason | undefined>(["refused", "file_errors"]);
/** Reasons that say nothing about the other episodes. */
const ABOUT_ONE_EPISODE = new Set<StopReason>(["no_match", "no_subtitles", "refused"]);
/** Whether the same run may still succeed at another time. */
export const canContinue = (reason: StopReason): boolean => !ABOUT_ONE_EPISODE.has(reason) && !NEEDS_ANOTHER_FILE.has(reason);

const UNEXPECTED = "Something went wrong. The details are in data/terminal.log.";
const fail = (message: string, reason: StopReason = "provider_error"): Outcome => ({ kind: "failed", reason, message });

/** What is being done now. The first step that is not done counts, also in a run that goes on after a stop. */
function currentStep(events: RunEvent[], { target }: Video): string | null {
  const step = readProgress(events).steps.find(({ status }) => status !== "done");
  if (!step) return null;
  if (step.name === "analyze" && isMovie(target)) return "Reading the movie";
  const parts = step.name === "translate" ? step.activity.length : 0;
  return parts > 0 ? `${STEP_TEXT.translate}, part ${parts + 1}` : STEP_TEXT[step.name];
}

/** Translates one episode or movie after another in this process, with the same rules and files as the website. */
export class Translator {
  private readonly runs: Runs;
  private work: Promise<void> = Promise.resolve();

  constructor(private readonly options: TranslatorOptions) {
    const { createDeps, runs, kv } = options;
    const manager: RunManager = new RunManager({
      allowsMovies: true,
      runs,
      access: new Access(kv),
      kv,
      createDeps,
      capUsd: null,
      launch: async (id, attempt) => {
        this.work = runToEnd(manager, id, attempt);
      },
    });
    this.runs = manager.as({ kind: "owner" });
  }

  /** Never throws. One that was already translated costs nothing, and one that was cut off goes on. */
  async translate(video: Video, onStep: (text: string) => void): Promise<Outcome> {
    try {
      const { library } = this.options;
      const stored = await library.read(video.target);
      if (stored !== null) return { kind: "already", srt: stored };

      const latest = (await this.runs.list()).find(({ target }) => isSameVideo(target, video.target));
      const canGoOn = latest && latest.status !== "uploaded" && !NEEDS_ANOTHER_FILE.has(latest.stop?.reason);
      const started = canGoOn ? await this.runs.resume(latest.id) : await this.runs.start(video);
      if (!started.ok) return fail(started.error);
      await this.follow(started.id, video, onStep);

      const run = await this.runs.get(started.id);
      if (run?.stop) return fail(clean(run.stop.message), run.stop.reason);
      const srt = await library.read(video.target);
      return srt === null ? fail(UNEXPECTED) : { kind: "translated", srt };
    } catch (error) {
      console.error("A translation failed:", error);
      return fail(UNEXPECTED);
    }
  }

  private async follow(id: string, video: Video, onStep: (text: string) => void): Promise<void> {
    const events: RunEvent[] = [];
    let last: string | null = null;
    let isDone = false;
    const work = this.work.then(() => {
      isDone = true;
    });
    while (!isDone) {
      events.push(...(await this.runs.events(id, events.length)));
      const step = currentStep(events, video);
      if (step && step !== last) onStep(step);
      last = step;
      await Promise.race([work, pause(this.options.pollMs ?? 300)]);
    }
  }
}

export type SeasonResult = {
  saved: number;
  failed: { episode: number; message: string }[];
  /** Why the season ended early: the key cannot be used, or nothing gets through. */
  stoppedBy: "account" | "failures" | null;
};

/** Going on would only repeat the same failure for every episode that is left. */
const MAX_FAILURES_IN_A_ROW = 3;

/** One episode after another, because each one teaches the glossary names that the next one needs. */
export async function translateSeason(
  episodes: Episode[],
  translate: (episode: Episode, index: number) => Promise<Outcome>,
): Promise<SeasonResult> {
  const result: SeasonResult = { saved: 0, failed: [], stoppedBy: null };
  let inARow = 0;
  for (const [index, episode] of episodes.entries()) {
    const outcome = await translate(episode, index);
    if (outcome.kind !== "failed") {
      result.saved++;
      inARow = 0;
      continue;
    }
    result.failed.push({ episode: episode.target.episode, message: outcome.message });
    if (outcome.reason === "account") return { ...result, stoppedBy: "account" };
    inARow = ABOUT_ONE_EPISODE.has(outcome.reason) ? 0 : inARow + 1;
    if (inARow === MAX_FAILURES_IN_A_ROW) return { ...result, stoppedBy: "failures" };
  }
  return result;
}

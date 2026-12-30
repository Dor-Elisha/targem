import { randomBytes } from "node:crypto";
import { fileCheckpoint } from "@/engine/checkpoints";
import { newRun } from "@/engine/new-run";
import { advanceRun } from "@/engine/pipeline";
import type { EngineDeps, LibraryEntry, RunStore } from "@/engine/ports";
import { OWNER, type RunRecord } from "@/engine/run";
import type { RunEvent, VideoRef } from "@/engine/types";
import { isMovie, isSameVideo, type Video } from "@/engine/video";
import type { Failure, FailureCode } from "@/lib/failure";
import type { Kv } from "@/providers/storage/kv";
import type { Access, Guest } from "./access";

export type Person = { kind: "owner" } | { kind: "guest"; guest: Guest };
export type FinishedFile = { entry: LibraryEntry; srt: string };
export type StartResult = { ok: true; id: string } | ({ ok: false } & Failure);

/** What pages and routes need, whether runs are real or replayed. */
export interface Runs {
  start(video: Video): Promise<StartResult>;
  resume(id: string): Promise<StartResult>;
  get(id: string): Promise<RunRecord | null>;
  list(): Promise<RunRecord[]>;
  events(id: string, from?: number): Promise<RunEvent[]>;
  /** The file of the newest finished run of an episode or movie. */
  finishedFile(target: VideoRef): Promise<FinishedFile | null>;
}

type Options = {
  runs: RunStore;
  access: Access;
  kv: Kv;
  createDeps: () => EngineDeps;
  /** The most one run may spend before its owner has to agree to more. Null for no limit. */
  capUsd: number | null;
  /** Movies are translated only on a private computer. Online they are refused, also for the owner. */
  allowsMovies: boolean;
  /** Gets `advance` called until the run is done, without waiting for it. */
  launch: (runId: string, attempt: string) => Promise<void>;
};

/** Longer than any slice may take. A run that stays silent for this long was cut off. */
const LOCK_SECONDS = 600;

/** Failed searches are not counted as episodes, so something else has to end them. */
const EXTRA_STARTS_PER_DAY = 10;
const DAY_SECONDS = 24 * 60 * 60;

const personLock = (startedBy: string) => `lock:by:${startedBy}`;
const seriesLock = (imdb: string) => `lock:series:${imdb}`;
const locksOf = (run: RunRecord) => [personLock(run.startedBy), seriesLock(run.target.imdb)];
/** Every start and resume holds its place under its own name, so an earlier attempt cannot continue beside a later one. */
const holderOf = (runId: string, attempt: string) => `${runId}:${attempt}`;
const runOf = (holder: string | null | undefined) => holder?.split(":")[0] ?? null;
const idOf = (person: Person) => (person.kind === "owner" ? OWNER : person.guest.id);
const refuse = (code: FailureCode, error: string, activeId: string | null = null): StartResult => ({ ok: false, code, activeId, error });

/** Decides who may run what, and does the work of a run slice by slice. */
export class RunManager {
  constructor(private readonly options: Options) {}

  /** Everything one person may see and do. */
  as(person: Person): Runs {
    const { runs } = this.options;
    const canSee = (run: RunRecord) => person.kind === "owner" || run.startedBy === person.guest.id;
    const find = async (id: string) => {
      const run = await runs.get(id);
      return run && canSee(run) ? run : null;
    };
    return {
      start: (video) => this.begin(newRun(video, { startedBy: idOf(person), capUsd: this.options.capUsd }), person),
      resume: async (id) => this.resume(await find(id), person),
      get: async (id) => {
        const run = await find(id);
        return run && ((await this.withLiveStatus([run]))[0] ?? null);
      },
      list: async () => this.withLiveStatus((await runs.list()).filter(canSee)),
      events: async (id, from) => ((await find(id)) ? runs.events(id, from) : []),
      finishedFile: async (target) => {
        const isFinished = (run: RunRecord) => run.status === "uploaded" && isSameVideo(run.target, target);
        const run = (await runs.list()).find((stored) => canSee(stored) && isFinished(stored));
        const file = run && (await runs.readCheckpoint(run.id, "file", fileCheckpoint));
        return file ? { entry: { ...run.target, title: run.title }, srt: file.srt } : null;
      },
    };
  }

  /** Does the next piece of work. True when nothing is left to do. */
  async advance(id: string, attempt: string, isFirst: boolean): Promise<boolean> {
    const { runs, access, kv, createDeps } = this.options;
    const run = await runs.get(id);
    if (!run || !(await kv.hold(locksOf(run), holderOf(id, attempt), LOCK_SECONDS))) return true;
    const { isDone } = await advanceRun(createDeps(), id, { isFirst });
    if (isDone) await this.release(run, attempt);
    // The first slice ends when the subtitles were found. From here on the episode costs something.
    else if (run.startedBy !== OWNER) await access.charge(run.startedBy, id);
    return isDone;
  }

  /** Frees the place of a run that failed in an unexpected way, so that it can be resumed at once. */
  async abandon(id: string, attempt: string): Promise<void> {
    const run = await this.options.runs.get(id);
    if (run) await this.release(run, attempt);
  }

  private async resume(run: RunRecord | null, person: Person): Promise<StartResult> {
    if (!run || run.status === "uploaded") return refuse("cannot_resume", "This run cannot be resumed");
    const isOverLimit = run.stop?.reason === "budget";
    if (isOverLimit && person.kind === "guest") return refuse("over_limit", "This episode needs more work than one run allows");
    const { capUsd: limit } = this.options;
    const capUsd = limit === null ? null : isOverLimit ? run.spentUsd + limit : run.capUsd;
    return this.begin({ ...run, capUsd, status: "running", stop: null }, person);
  }

  private async begin(run: RunRecord, person: Person): Promise<StartResult> {
    const { runs, access, kv, createDeps, launch, allowsMovies } = this.options;
    if (isMovie(run.target) && !allowsMovies) return refuse("movies_local_only", "Movies can only be translated on your own computer");
    // Fails here when a setting is missing, before anything is stored.
    createDeps();
    const attempt = randomBytes(6).toString("hex");
    const holder = holderOf(run.id, attempt);
    if (!(await kv.hold([personLock(run.startedBy)], holder, LOCK_SECONDS))) {
      const activeId = runOf(await kv.get(personLock(run.startedBy)));
      const active = activeId && (await runs.get(activeId));
      return refuse("other_active", `Another ${active && isMovie(active.target) ? "movie" : "episode"} is being translated`, activeId);
    }
    try {
      if (!(await kv.hold([seriesLock(run.target.imdb)], holder, LOCK_SECONDS))) {
        await this.release(run, attempt);
        return refuse("series_busy", "This series is being translated right now. Try again in a few minutes");
      }
      // Checked while holding the place, so two requests cannot both take the last episode.
      if (person.kind === "guest" && !(await access.canUse(person.guest, run.id))) {
        await this.release(run, attempt);
        return refuse("no_episodes_left", "You have used all your episodes");
      }
      if (person.kind === "guest" && !(await this.mayStartToday(person.guest))) {
        await this.release(run, attempt);
        return refuse("daily_limit", "You have started many runs today. Try again tomorrow");
      }
      await runs.save(run);
      await launch(run.id, attempt);
      return { ok: true, id: run.id };
    } catch (error) {
      await this.release(run, attempt);
      throw error;
    }
  }

  private async mayStartToday({ id, episodes }: Guest): Promise<boolean> {
    return (await this.options.kv.increment(`starts:${id}`, DAY_SECONDS)) <= episodes + EXTRA_STARTS_PER_DAY;
  }

  private async release(run: RunRecord, attempt: string): Promise<void> {
    const { kv } = this.options;
    await Promise.all(locksOf(run).map((key) => kv.release(key, holderOf(run.id, attempt))));
  }

  /** A stored run that says "running" but holds no place was cut off. */
  private async withLiveStatus(runs: RunRecord[]): Promise<RunRecord[]> {
    const running = runs.filter((run) => run.status === "running");
    const holders = await this.options.kv.getMany(running.map((run) => personLock(run.startedBy)));
    const withStatus = async (run: RunRecord): Promise<RunRecord> => {
      if (run.status !== "running" || runOf(holders[running.indexOf(run)]) === run.id) return run;
      // It may have ended between the two reads.
      const latest = (await this.options.runs.get(run.id)) ?? run;
      return latest.status === "running" ? { ...latest, status: "interrupted" } : latest;
    };
    return Promise.all(runs.map(withStatus));
  }
}

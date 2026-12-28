import type { z } from "zod";
import { alignCues } from "./align";
import { analysisSchema, analyze } from "./agents/analyze";
import { locate, type LocatedFiles } from "./agents/locate";
import { review } from "./agents/review";
import { fixCues, replaceCues, translateScene, type TranslatedCue, type TranslationInput } from "./agents/translate";
import { Budget } from "./budget";
import { fileCheckpoint, locateCheckpoint, reviewCheckpoint, sceneCheckpoint } from "./checkpoints";
import { RunStopped } from "./errors";
import { buildSrt, type FileProblem } from "./file-rules";
import { mergeGlossary, type GlossaryAdditions } from "./glossary";
import type { AddonEntry, AgentContext, EngineDeps } from "./ports";
import { analyzePrompt } from "./prompts/analyze";
import { locatePrompt } from "./prompts/locate";
import { reviewPrompt } from "./prompts/review";
import { translatePrompt } from "./prompts/translate";
import { clock } from "./render";
import type { RunRecord, RunSummary } from "./run";
import type { EpisodeRef, Lang, ReviewIssue, RunEvent, RunEventBody, StepName } from "./types";

export const REVIEW_ROUNDS = 2;
const VERIFY_ATTEMPTS = 6;
const VERIFY_DELAY_MS = 10_000;
const REPORTED_ERRORS = 5;

const promptVersions = {
  locate: locatePrompt.version,
  analyze: analyzePrompt.version,
  translate: translatePrompt.version,
  review: reviewPrompt.version,
};

type Review = { lines: TranslatedCue[]; unchecked: number[] };
type CheckedFile = z.infer<typeof fileCheckpoint>;

const isSame = (a: EpisodeRef, b: EpisodeRef) =>
  a.imdb === b.imdb && a.season === b.season && a.episode === b.episode;

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? "" : "s"}`;

const plainTitle = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Recognises a request for an uploaded episode by its text alone, before any model call is paid for. */
function findRequested(input: string, uploaded: AddonEntry[]): AddonEntry | undefined {
  const match = /^(.+?)\bs?(\d+)\s*[ex](\d+)\s*$/i.exec(input);
  if (!match) return undefined;
  const title = plainTitle(match[1] ?? "");
  const [season, episode] = [Number(match[2]), Number(match[3])];
  return uploaded.find(
    (entry) => title !== "" && plainTitle(entry.title) === title && entry.season === season && entry.episode === episode,
  );
}

function alreadyUploaded({ title, season, episode }: AddonEntry): RunStopped {
  const pad = (value: number) => String(value).padStart(2, "0");
  return new RunStopped("already_uploaded", `${title} S${pad(season)}E${pad(episode)} is already in the cloud.`);
}

function missingReferences(refs: LocatedFiles["refs"]): Lang[] {
  const missing: Lang[] = [];
  if (!refs.jpn) missing.push("jpn");
  if (!refs.ara) missing.push("ara");
  if (!refs.por && !refs.pob) missing.push("por");
  return missing;
}

/** Runs the steps of one episode in order. Each step first looks for what an earlier attempt saved. */
class EpisodeRun {
  private readonly ctx: AgentContext;
  private writes: Promise<void> = Promise.resolve();

  constructor(
    private readonly deps: EngineDeps,
    private readonly run: RunRecord,
    private readonly onEvent: (event: RunEvent) => void,
  ) {
    const budget = new Budget(run.capUsd, run.spentUsd);
    this.ctx = {
      model: deps.model,
      budget,
      emit: (event) => {
        this.emit(event);
        if (event.type === "model_call") {
          run.spentUsd = budget.spentUsd;
          this.saveRun();
        }
      },
    };
  }

  async execute(): Promise<RunRecord> {
    Object.assign(this.run, { status: "running", stop: null, promptVersions });
    this.saveRun();
    try {
      await this.steps();
      this.run.status = "uploaded";
      this.saveRun();
      this.emit({ type: "finished" });
    } catch (error) {
      this.stop(error);
    }
    await this.flush();
    return this.run;
  }

  private async steps(): Promise<void> {
    // A wrong password should surface now, not after a translation was paid for.
    const uploaded = await this.deps.addon.list();
    const known = findRequested(this.run.input, uploaded);
    if (known && !this.run.uploadStarted) throw alreadyUploaded(known);

    const files = await this.step("locate", () => this.locate());
    const { input, additions } = await this.step("analyze", () => this.analyze(files));
    const draft = await this.step("translate", () => this.translate(input));
    const reviewed = await this.step("review", () => this.review(input, draft));
    const file = await this.step("check", () => this.check(input, reviewed.lines));
    this.run.summary = await this.summarize(files, reviewed, file, additions);
    await this.step("publish", () => this.publish(files, file, additions));
  }

  private async locate() {
    const files = await this.once("locate", locateCheckpoint, () =>
      locate(this.ctx, this.deps.source, this.run.input),
    );
    const { target, source, evidence } = files.located;
    await this.assertNotUploaded(files.located);
    const filedAt = isSame(target, source) ? "" : `, filed under season ${source.season} episode ${source.episode}`;
    const summary = `Season ${target.season} episode ${target.episode}${filedAt}. ${evidence.detail}`;
    return { value: files, summary };
  }

  private async analyze({ located, base, refs }: LocatedFiles) {
    const cues = alignCues(base, refs);
    const known = await this.deps.glossaries.load(located.target.imdb, located.title);
    const analysis = await this.once("analyze", analysisSchema, () => analyze(this.ctx, cues, known));
    const { glossary, added } = mergeGlossary(known, analysis.additions);
    const input: TranslationInput = { cues, analysis, glossary };
    const summary = `${count(cues.length, "cue")} in ${count(analysis.scenes.length, "scene")}, ${count(added.length, "new glossary suggestion")}`;
    return { value: { input, additions: analysis.additions }, summary };
  }

  private async translate(input: TranslationInput) {
    const done: TranslatedCue[][] = [];
    for (const scene of input.analysis.scenes.keys()) {
      const lines = await this.once(`scene-${scene + 1}`, sceneCheckpoint, () =>
        translateScene(this.ctx, input, scene, done),
      );
      done.push(lines);
    }
    return { value: done.flat(), summary: count(done.length, "scene") };
  }

  private async review(input: TranslationInput, draft: TranslatedCue[]) {
    let result: Review = { lines: draft, unchecked: [] };
    let found = 0;
    for (let round = 1; round <= REVIEW_ROUNDS; round++) {
      const { lines: current } = result;
      const { issues, lines } = await this.once(`review-${round}`, reviewCheckpoint, async () => {
        const issues = await review(this.ctx, input, current, round);
        return { issues, lines: await this.fix(input, current, issues) };
      });
      result = { lines, unchecked: issues.map((issue) => issue.cue) };
      found += issues.length;
      if (issues.length === 0) break;
    }
    return { value: result, summary: found === 0 ? "No problems found" : `${count(found, "problem")} corrected` };
  }

  private async check(input: TranslationInput, reviewed: TranslatedCue[]) {
    const file = await this.once("file", fileCheckpoint, async (): Promise<CheckedFile> => {
      const first = buildSrt(input.cues, reviewed);
      if (first.ok) return { srt: first.srt, warnings: first.warnings, lines: reviewed, corrected: [] };

      const issues = first.errors.flatMap(({ cue, rule, detail }): ReviewIssue[] => {
        const reason = `The file cannot be used (${rule}): ${detail}`;
        return cue === null ? [] : [{ cue, kind: "readability", severity: "high", reason, suggestion: null }];
      });
      const lines = await this.fix(input, reviewed, issues);
      const second = buildSrt(input.cues, lines);
      if (!second.ok) throw new RunStopped("file_errors", describeErrors(second.errors));
      return { srt: second.srt, warnings: second.warnings, lines, corrected: issues.map((issue) => issue.cue) };
    });
    return { value: file, summary: `The file is valid, with ${count(file.warnings.length, "warning")}` };
  }

  private async publish({ located }: LocatedFiles, { srt }: CheckedFile, additions: GlossaryAdditions) {
    const { target, title, kitsuId } = located;
    await this.assertNotUploaded(located);
    this.run.uploadStarted = true;
    this.saveRun();
    await this.flush();
    await this.deps.addon.upload({ ...target, title, kitsuId, srt });
    await this.verifyUpload(target, srt);

    // Loaded again because the owner may have edited it in the meantime.
    const current = await this.deps.glossaries.load(target.imdb, title);
    const { glossary, added } = mergeGlossary(current, additions);
    if (added.length > 0) await this.deps.glossaries.save(glossary);
    return { value: undefined, summary: "The copy on the addon is identical" };
  }

  private async verifyUpload(target: EpisodeRef, srt: string): Promise<void> {
    for (let attempt = 1; attempt <= VERIFY_ATTEMPTS; attempt++) {
      if ((await this.deps.addon.read(target)) === srt) return;
      if (attempt < VERIFY_ATTEMPTS) await this.deps.wait(VERIFY_DELAY_MS);
    }
    throw new RunStopped("provider_error", "The copy on the addon does not match the file yet. Resume to try again.");
  }

  private async assertNotUploaded({ target, title }: LocatedFiles["located"]): Promise<void> {
    if (this.run.uploadStarted) return;
    const uploaded = await this.deps.addon.list();
    if (uploaded.some((entry) => isSame(entry, target))) throw alreadyUploaded({ ...target, title });
  }

  private async fix(input: TranslationInput, lines: TranslatedCue[], issues: ReviewIssue[]): Promise<TranslatedCue[]> {
    const fixes = await fixCues(this.ctx, input, lines, issues);
    const before = new Map(lines.map((line) => [line.cue, line.lines]));
    for (const { cue, lines: after } of fixes) {
      this.emit({ type: "fix", cue, before: before.get(cue) ?? [], after });
    }
    return replaceCues(lines, fixes);
  }

  private async summarize(
    { located, base, refs }: LocatedFiles,
    { unchecked }: Review,
    file: CheckedFile,
    additions: GlossaryAdditions,
  ): Promise<RunSummary> {
    const { target, title, evidence } = located;
    const { added, conflicts } = mergeGlossary(await this.deps.glossaries.load(target.imdb, title), additions);
    const notRechecked = new Set([...unchecked, ...file.corrected]);
    const startOf = new Map(base.map((cue) => [cue.index, cue.startMs]));
    const uncertain = file.lines.flatMap(({ cue, lines, confidence, note }) => {
      if (confidence === "high" && !notRechecked.has(cue)) return [];
      const reason =
        confidence === "low"
          ? (note ?? "The translator was not sure")
          : "Corrected in the last review and not checked again";
      return [{ cue, time: clock(startOf.get(cue) ?? 0), text: lines.join(" / "), reason }];
    });
    return {
      title,
      episode: target,
      cues: base.length,
      evidence,
      uncertain,
      warnings: file.warnings,
      missingRefs: missingReferences(refs),
      added,
      conflicts,
    };
  }

  private async step<T>(step: StepName, work: () => Promise<{ value: T; summary: string }>): Promise<T> {
    this.emit({ type: "step", step, status: "started" });
    const { value, summary } = await work();
    this.emit({ type: "step", step, status: "done", summary });
    await this.flush();
    return value;
  }

  /** Returns what an earlier attempt saved under this name, or does the work and saves it. */
  private async once<T>(name: string, schema: z.ZodType<T>, work: () => Promise<T>): Promise<T> {
    const saved = await this.deps.runs.readCheckpoint(this.run.id, name, schema);
    if (saved !== null) return saved;
    const value = await work();
    await this.deps.runs.writeCheckpoint(this.run.id, name, value);
    return value;
  }

  private stop(error: unknown): void {
    if (!(error instanceof RunStopped)) console.error(`Run ${this.run.id} failed:`, error);
    const { reason, message } =
      error instanceof RunStopped
        ? error
        : new RunStopped("provider_error", "Something went wrong. The details are in the server log.");
    this.run.status = "stopped";
    this.run.stop = { reason, message };
    this.saveRun();
    this.emit({ type: "stopped", reason, message });
  }

  private emit(body: RunEventBody): void {
    const event: RunEvent = { ...body, at: new Date().toISOString() };
    this.enqueue(() => this.deps.runs.appendEvent(this.run.id, event));
    this.onEvent(event);
  }

  private saveRun(): void {
    const snapshot = structuredClone(this.run);
    this.enqueue(() => this.deps.runs.save(snapshot));
  }

  /** Writes happen one after another, in the order they were asked for. */
  private enqueue(write: () => Promise<void>): void {
    this.writes = this.writes.then(write);
    // A failed write is reported by the next flush, not as an unhandled rejection.
    this.writes.catch(() => undefined);
  }

  private async flush(): Promise<void> {
    const pending = this.writes;
    this.writes = Promise.resolve();
    await pending;
  }
}

function describeErrors(errors: FileProblem[]): string {
  const shown = errors
    .slice(0, REPORTED_ERRORS)
    .map(({ cue, rule }) => (cue === null ? rule : `cue ${cue}: ${rule}`))
    .join(", ");
  const rest = errors.length > REPORTED_ERRORS ? `, and ${errors.length - REPORTED_ERRORS} more` : "";
  return `The file still has errors, so it was not uploaded (${shown}${rest}).`;
}

/** Runs a stored episode from wherever it stopped, until it is uploaded or has to stop again. */
export async function runPipeline(
  deps: EngineDeps,
  runId: string,
  onEvent: (event: RunEvent) => void,
): Promise<RunRecord> {
  const run = await deps.runs.get(runId);
  if (!run) throw new Error(`There is no run ${runId}`);
  if (run.status === "uploaded") return run;
  return new EpisodeRun(deps, run, onEvent).execute();
}

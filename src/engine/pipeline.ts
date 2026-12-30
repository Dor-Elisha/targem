import type { z } from "zod";
import { alignCues } from "./align";
import { analysisSchema, analyze, type Analysis } from "./agents/analyze";
import { locate, type LocatedFiles } from "./agents/locate";
import { locateMovie } from "./agents/locate-movie";
import { review } from "./agents/review";
import { fixCues, replaceCues, translateScene, type TranslatedCue, type TranslationInput } from "./agents/translate";
import { Budget } from "./budget";
import { fileCheckpoint, locateCheckpoint, reviewCheckpoint, reviewIssuesCheckpoint, sceneCheckpoint } from "./checkpoints";
import { RunStopped } from "./errors";
import { buildSrt, type FileProblem } from "./file-rules";
import { mergeGlossary, type GlossaryAdditions } from "./glossary";
import { divide } from "./parts";
import type { AgentContext, EngineDeps } from "./ports";
import { analyzePrompt } from "./prompts/analyze";
import { locatePrompt } from "./prompts/locate";
import { locateMoviePrompt } from "./prompts/locate-movie";
import { MOVIE_VERSION } from "./prompts/movie";
import { reviewPrompt } from "./prompts/review";
import { SOURCE_LANGUAGE_VERSION } from "./prompts/source-language";
import { translatePrompt } from "./prompts/translate";
import { clock } from "./render";
import type { RunRecord, RunSummary } from "./run";
import type { Lang, ReviewIssue, RunEvent, RunEventBody, StepName, VideoRef } from "./types";
import { isMovie, isSameVideo, videoName, type Video } from "./video";

export const REVIEW_ROUNDS = 2;
const VERIFY_ATTEMPTS = 6;
const VERIFY_DELAY_MS = 10_000;
const REPORTED_ERRORS = 5;

/** A movie can need hundreds of corrections. More than this in one answer could be cut off. */
const FIXES_IN_ONE_REQUEST = 100;

const sharedVersions = {
  analyze: analyzePrompt.version,
  translate: translatePrompt.version,
  review: reviewPrompt.version,
  sourceLanguage: SOURCE_LANGUAGE_VERSION,
};
const promptVersionsFor = (target: VideoRef) =>
  isMovie(target)
    ? { locateMovie: locateMoviePrompt.version, ...sharedVersions, movie: MOVIE_VERSION }
    : { locate: locatePrompt.version, ...sharedVersions };

/** Ends a slice after a new piece of work was saved. It is not a failure, so it never leaves this file. */
class SliceDone extends Error {}

type Slice = { run: RunRecord; isDone: boolean };
type Review = { lines: TranslatedCue[]; unchecked: number[] };
type CheckedFile = z.infer<typeof fileCheckpoint>;

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? "" : "s"}`;

const alreadyUploaded = (video: Video) =>
  new RunStopped("already_uploaded", `${videoName(video)} is already translated.`);

/** Languages that would have helped: the original for meaning, Arabic and Portuguese for gender. */
function missingReferences({ located, refs }: LocatedFiles, original: Lang | null): Lang[] {
  const has = (lang: Lang) => located.lang === lang || refs[lang] !== undefined;
  const missing: Lang[] = [];
  if (original && original !== "eng" && !has(original)) missing.push(original);
  if (!has("ara") && original !== "ara") missing.push("ara");
  if (!has("por") && !has("pob") && original !== "por" && original !== "pob") missing.push("por");
  return missing;
}

/**
 * Goes through the steps of one episode or movie in order. Each step first looks for what was already saved, and the first new
 * piece of work ends the slice, so a run can be spread over many short requests.
 */
class VideoRun {
  private readonly ctx: AgentContext;
  private writes: Promise<void> = Promise.resolve();
  /** Step events that earlier slices of this attempt already reported. */
  private reported = new Set<string>();

  constructor(
    private readonly deps: EngineDeps,
    private readonly run: RunRecord,
  ) {
    const budget = new Budget({ capUsd: run.capUsd, spentUsd: run.spentUsd, prices: deps.model.prices });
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

  async advance(isFirst: boolean): Promise<Slice> {
    this.reported = reportedSteps(await this.deps.runs.events(this.run.id));
    Object.assign(this.run, { status: "running", stop: null, promptVersions: promptVersionsFor(this.run.target) });
    this.saveRun();
    try {
      // A wrong password should surface now, not after a translation was paid for.
      // An episode that is already translated should not cost anything either.
      if (isFirst) await this.assertNotUploaded();
      await this.steps();
      // The event comes before the status, so whoever sees that a run ended can also see how.
      this.emit({ type: "finished" });
      this.run.status = "uploaded";
      this.saveRun();
    } catch (error) {
      if (error instanceof SliceDone) {
        await this.flush();
        return { run: this.run, isDone: false };
      }
      this.stop(error);
    }
    await this.flush();
    return { run: this.run, isDone: true };
  }

  private async steps(): Promise<void> {
    const files = await this.step("locate", () => this.locate());
    const input = await this.step("analyze", () => this.analyze(files));
    const draft = await this.step("translate", () => this.translate(input));
    const reviewed = await this.step("review", () => this.review(input, draft));
    const file = await this.step("check", () => this.check(input, reviewed.lines));
    this.run.summary = await this.summarize(files, input.analysis, reviewed, file);
    await this.step("publish", () => this.publish(files, file, input.analysis.additions));
  }

  private async locate() {
    const files = await this.once("locate", locateCheckpoint, () => {
      const { title, target } = this.run;
      const { source } = this.deps;
      return isMovie(target) ? locateMovie(this.ctx, source, { title, target }) : locate(this.ctx, source, { title, target });
    });
    const { target, source, evidence } = files.located;
    if (isMovie(target) || isMovie(source)) return { value: files, summary: evidence.detail };
    const filedAt = isSameVideo(target, source) ? "" : `, filed under season ${source.season} episode ${source.episode}`;
    const summary = `Season ${target.season} episode ${target.episode}${filedAt}. ${evidence.detail}`;
    return { value: files, summary };
  }

  private async analyze({ located, base, refs }: LocatedFiles) {
    const cues = alignCues(base, refs);
    const { lang } = located;
    const about = { cues, lang, isMovie: isMovie(located.target) };
    const known = await this.deps.glossaries.load(located.target.imdb, located.title);
    const analysis = await this.once("analyze", analysisSchema, () =>
      analyze(this.ctx, { ...about, glossary: known }, (name, work) => this.once(name, analysisSchema, work)),
    );
    const { glossary, added } = mergeGlossary(known, analysis.additions);
    const input: TranslationInput = { ...about, analysis, glossary };
    const summary = `${count(cues.length, "cue")} in ${count(analysis.scenes.length, "scene")}, ${count(added.length, "new glossary suggestion")}`;
    return { value: input, summary };
  }

  private async translate(input: TranslationInput) {
    const done: TranslatedCue[][] = [];
    const total = input.analysis.scenes.length;
    for (const scene of input.analysis.scenes.keys()) {
      const lines = await this.once(`scene-${scene + 1}`, sceneCheckpoint, async () => {
        if (scene === 0) this.emit({ type: "scene", done: 0, total });
        const lines = await translateScene(this.ctx, input, scene, done);
        this.emit({ type: "scene", done: scene + 1, total });
        return lines;
      });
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
        const issues = await this.once(`issues-${round}`, reviewIssuesCheckpoint, () =>
          review(this.ctx, input, current, round, (part, work) => this.once(`issues-${round}-${part}`, reviewIssuesCheckpoint, work)),
        );
        return { issues, lines: await this.fix(input, current, issues, `${round}`) };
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
      const lines = await this.fix(input, reviewed, issues, "file");
      const second = buildSrt(input.cues, lines);
      if (!second.ok) throw new RunStopped("file_errors", describeErrors(second.errors));
      return { srt: second.srt, warnings: second.warnings, lines, corrected: issues.map((issue) => issue.cue) };
    });
    return { value: file, summary: `The file is valid, with ${count(file.warnings.length, "warning")}` };
  }

  private async publish({ located }: LocatedFiles, { srt }: CheckedFile, additions: GlossaryAdditions) {
    const { target, title, kitsuId } = located;
    await this.assertNotUploaded();
    this.run.uploadStarted = true;
    this.saveRun();
    await this.flush();
    await this.deps.library.save({ ...target, title, kitsuId, srt });
    await this.verifyUpload(target, srt);

    // Loaded again because the owner may have edited it in the meantime.
    const current = await this.deps.glossaries.load(target.imdb, title);
    const { glossary, added } = mergeGlossary(current, additions);
    if (added.length > 0) await this.deps.glossaries.save(glossary);
    return { value: undefined, summary: "The saved copy is identical" };
  }

  private async verifyUpload(target: VideoRef, srt: string): Promise<void> {
    for (let attempt = 1; attempt <= VERIFY_ATTEMPTS; attempt++) {
      if ((await this.deps.library.read(target)) === srt) return;
      if (attempt < VERIFY_ATTEMPTS) await this.deps.wait(VERIFY_DELAY_MS);
    }
    throw new RunStopped("provider_error", "The saved copy does not match the file yet. Resume to try again.");
  }

  private async assertNotUploaded(): Promise<void> {
    const uploaded = await this.deps.library.list();
    const isUploaded = uploaded.some((entry) => isSameVideo(entry, this.run.target));
    if (isUploaded && !this.run.uploadStarted) throw alreadyUploaded(this.run);
  }

  private async fix(input: TranslationInput, lines: TranslatedCue[], issues: ReviewIssue[], name: string): Promise<TranslatedCue[]> {
    const fixes = await this.fixesFor(input, lines, issues, name);
    const before = new Map(lines.map((line) => [line.cue, line.lines]));
    for (const { cue, lines: after } of fixes) {
      this.emit({ type: "fix", cue, before: before.get(cue) ?? [], after });
    }
    return replaceCues(lines, fixes);
  }

  /** The corrections of an episode come in one answer, and those of a movie in as many as they need. */
  private async fixesFor(input: TranslationInput, lines: TranslatedCue[], issues: ReviewIssue[], name: string): Promise<TranslatedCue[]> {
    const affected = [...new Set(issues.map(({ cue }) => cue))].sort((a, b) => a - b);
    if (!input.isMovie || affected.length <= FIXES_IN_ONE_REQUEST) return fixCues(this.ctx, input, lines, issues);
    const fixes: TranslatedCue[] = [];
    for (const [i, { first, last }] of divide(affected.length, FIXES_IN_ONE_REQUEST).entries()) {
      const batch = new Set(affected.slice(first - 1, last));
      const some = issues.filter(({ cue }) => batch.has(cue));
      const work = () => fixCues(this.ctx, input, replaceCues(lines, fixes), some);
      fixes.push(...(await this.once(`fixes-${name}-${i + 1}`, sceneCheckpoint, work)));
    }
    return fixes;
  }

  private async summarize(
    files: LocatedFiles,
    { additions, originalLanguage }: Analysis,
    { unchecked }: Review,
    file: CheckedFile,
  ): Promise<RunSummary> {
    const { located, base } = files;
    const { target, title, evidence, lang, fileName } = located;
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
      sourceLang: lang,
      sourceFile: fileName,
      evidence,
      uncertain,
      warnings: file.warnings,
      missingRefs: missingReferences(files, originalLanguage),
      added,
      conflicts,
    };
  }

  private async step<T>(step: StepName, work: () => Promise<{ value: T; summary: string }>): Promise<T> {
    if (!this.reported.has(`${step} started`)) this.emit({ type: "step", step, status: "started" });
    const { value, summary } = await work();
    if (!this.reported.has(`${step} done`)) this.emit({ type: "step", step, status: "done", summary });
    await this.flush();
    return value;
  }

  /** Returns what was saved under this name. Otherwise does the work, saves it and ends the slice. */
  private async once<T>(name: string, schema: z.ZodType<T>, work: () => Promise<T>): Promise<T> {
    const saved = await this.deps.runs.readCheckpoint(this.run.id, name, schema);
    if (saved !== null) return saved;
    const value = await work();
    await this.deps.runs.writeCheckpoint(this.run.id, name, value);
    throw new SliceDone(name);
  }

  private stop(error: unknown): void {
    if (!(error instanceof RunStopped)) console.error(`Run ${this.run.id} failed:`, error);
    const { reason, message } =
      error instanceof RunStopped
        ? error
        : new RunStopped("provider_error", "Something went wrong. The details are in the log.");
    this.emit({ type: "stopped", reason, message });
    this.run.status = "stopped";
    this.run.stop = { reason, message };
    this.saveRun();
  }

  private emit(body: RunEventBody): void {
    const event: RunEvent = { ...body, at: new Date().toISOString() };
    this.enqueue(() => this.deps.runs.appendEvent(this.run.id, event));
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
  return `The file still has errors, so it was not saved (${shown}${rest}).`;
}

/** The step events since the last stop. A resumed run reports its steps again. */
function reportedSteps(events: RunEvent[]): Set<string> {
  const current = events.slice(events.findLastIndex((event) => event.type === "stopped") + 1);
  return new Set(current.flatMap((event) => (event.type === "step" ? [`${event.step} ${event.status}`] : [])));
}

/**
 * Does the next piece of work of a stored run. The first slice after a start or a resume also checks the library.
 * A later slice of a run that has ended changes nothing, so a repeated request is harmless.
 */
export async function advanceRun(deps: EngineDeps, runId: string, { isFirst }: { isFirst: boolean }): Promise<Slice> {
  const run = await deps.runs.get(runId);
  if (!run) throw new Error(`There is no run ${runId}`);
  if (run.status === "uploaded" || (run.status === "stopped" && !isFirst)) return { run, isDone: true };
  return new VideoRun(deps, run).advance(isFirst);
}

/** Runs a stored episode or movie from wherever it stopped, until it is uploaded or has to stop again. */
export async function runPipeline(deps: EngineDeps, runId: string): Promise<RunRecord> {
  for (let isFirst = true; ; isFirst = false) {
    const { run, isDone } = await advanceRun(deps, runId, { isFirst });
    if (isDone) return run;
  }
}

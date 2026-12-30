import { z } from "zod";
import { findOffset } from "../align";
import { RunStopped } from "../errors";
import type { AgentContext, SubtitleFile, SubtitleSource } from "../ports";
import { locatePrompt } from "../prompts/locate";
import { parseSrt } from "../srt";
import { defineTool, runToolAgent } from "../tool-agent";
import { LANGS, episodeRefSchema, type Cue, type Lang, type VideoRef } from "../types";
import { isMovie, videoName, type Episode } from "../video";

const MAX_STEPS = 12;
const MAX_TOKENS = 8000;
export const MIN_CUES = 20;
/** Cues of unrelated episodes start together about a quarter of the time. Below this, a file is not a reference. */
const MIN_REFERENCE_MATCH = 0.4;
const REFERENCE_TRIES = 3;
const DOWNLOAD_TRIES = 2;
export const LIBRARY_IS_DOWN = "The subtitle library is not responding. Try again later.";
const SAMPLE_START = 15;
const SAMPLE_END = 5;

const choice = z.object({
  outcome: z.enum(["found", "no_match", "no_subtitles"]),
  explanation: z.string(),
  source: episodeRefSchema.nullable().describe("Where the subtitle library files it"),
  kitsuId: z.string().nullable(),
  fileId: z.string().nullable(),
  evidence: z.enum(["confirmed", "unverified"]).nullable(),
});
type Choice = Omit<z.infer<typeof choice>, "source"> & { source: VideoRef | null };

export type Located = {
  title: string;
  target: VideoRef;
  source: VideoRef;
  kitsuId: string | null;
  fileId: string;
  /** Null in older runs, which did not keep it. */
  fileName: string | null;
  /** The language of that file, as the subtitle library names it. */
  lang: string;
  evidence: { status: "confirmed" | "unverified"; detail: string };
};
export type References = Partial<Record<Lang, Cue[]>>;
export type LocatedFiles = { located: Located; base: Cue[]; refs: References };

const keyOf = (ref: VideoRef) => (isMovie(ref) ? ref.imdb : `${ref.imdb}:${ref.season}:${ref.episode}`);

/** A file with the position it is listed at and everything else listed there. */
type ListedFile = { file: SubtitleFile; ref: VideoRef; siblings: SubtitleFile[] };
type Reference = { lang: Lang; cues: Cue[]; match: number };

/** Remembers which files were looked at, so a choice can be checked against facts. */
export class SourceLibrary {
  private readonly kitsuIds = new Set<string>();
  private readonly files = new Map<string, ListedFile>();
  private readonly downloads = new Map<string, Promise<Cue[]>>();
  /** How many times each file the agent asked to see could not be downloaded. */
  private readonly failures = new Map<string, number>();
  private readonly inspected = new Map<string, Cue[]>();
  private readonly lists = { answered: 0, failed: 0 };

  constructor(private readonly source: SubtitleSource) {}

  async searchSeries(title: string): Promise<string> {
    const hits = await this.source.searchSeries(title);
    for (const { source, id } of hits) if (source === "kitsu") this.kitsuIds.add(id);
    return hits.length > 0 ? JSON.stringify(hits) : "No series has that name.";
  }

  async listEpisodes(imdb: string, season: number): Promise<string> {
    const episodes = await this.source.listEpisodes(imdb, season);
    return episodes.length > 0 ? JSON.stringify(episodes) : "The catalog lists no episodes for that season.";
  }

  async listSubtitles(ref: VideoRef): Promise<string> {
    const files = await this.source.listSubtitles(ref).catch((error: unknown) => {
      this.lists.failed++;
      throw error;
    });
    this.lists.answered++;
    for (const file of files) this.files.set(file.id, { file, ref, siblings: files });
    if (files.length === 0) return "There are no subtitles at that position.";
    return JSON.stringify(files.map(({ id, lang, fileName }) => ({ fileId: id, lang, fileName })));
  }

  async inspect(fileId: string): Promise<string> {
    const entry = this.files.get(fileId);
    if (!entry) throw new Error("That file is not in any list you have asked for.");
    const cues = await this.cuesOf(entry.file).catch((error: unknown) => {
      this.failures.set(fileId, (this.failures.get(fileId) ?? 0) + 1);
      throw error;
    });
    this.inspected.set(fileId, cues);
    if (cues.length === 0) return "This is not a readable SRT file.";

    const references = await this.bestReferences(entry, cues);
    const agreement = references.map(({ lang, match }) => `${lang} ${Math.round(match * 100)}%`);
    const tail = Math.max(SAMPLE_START, cues.length - SAMPLE_END);
    const text = (sample: Cue[]) => sample.map((cue) => cue.lines.join(" / ")).join("\n");
    return [
      `${cues.length} cues. Timing agreement with references: ${agreement.join(", ") || "no references"}.`,
      `<subtitle_data>\n${text(cues.slice(0, SAMPLE_START))}\n…\n${text(cues.slice(tail))}\n</subtitle_data>`,
    ].join("\n");
  }

  /** What other languages say in this episode. Files that fit another episode are left out. */
  async references(fileId: string): Promise<References> {
    const best = await this.bestReferences(this.listed(fileId), this.chosen(fileId));
    return Object.fromEntries(
      best.filter(({ match }) => match >= MIN_REFERENCE_MATCH).map(({ lang, cues }) => [lang, cues]),
    );
  }

  private async bestReferences({ file, siblings }: ListedFile, base: Cue[]): Promise<Reference[]> {
    const others = LANGS.filter((lang) => lang !== file.lang);
    const found = await Promise.all(others.map((lang) => this.bestReference(lang, siblings, base)));
    return found.filter((reference) => reference !== null);
  }

  /** The first file of a language that fits, or else the closest one. */
  private async bestReference(lang: Lang, siblings: SubtitleFile[], base: Cue[]): Promise<Reference | null> {
    let best: Reference | null = null;
    for (const file of siblings.filter((sibling) => sibling.lang === lang).slice(0, REFERENCE_TRIES)) {
      const cues = await this.cuesOf(file).catch(() => []);
      if (cues.length < MIN_CUES) continue;
      const { match } = findOffset(base, cues);
      if (!best || match > best.match) best = { lang, cues, match };
      if (match >= MIN_REFERENCE_MATCH) break;
    }
    return best;
  }

  get listedFiles(): SubtitleFile[] {
    return [...this.files.values()].map(({ file }) => file);
  }

  languageOf(fileId: string): string {
    return this.listed(fileId).file.lang;
  }

  nameOf(fileId: string): string {
    return this.listed(fileId).file.fileName;
  }

  private listed(fileId: string): ListedFile {
    const entry = this.files.get(fileId);
    if (!entry) throw new Error("A file that was never listed was accepted");
    return entry;
  }

  chosen(fileId: string): Cue[] {
    return this.inspected.get(fileId) ?? [];
  }

  /** True when no list, or no file, could be read. Then nothing is known about the episode. */
  get isUnreachable(): boolean {
    const { answered, failed } = this.lists;
    return (failed > 0 && answered === 0) || (this.failures.size > 0 && this.inspected.size === 0);
  }

  /** True once the agent has seen what is in a file, or that it cannot be downloaded. */
  private isSettled = ({ file }: ListedFile): boolean =>
    this.inspected.has(file.id) || (this.failures.get(file.id) ?? 0) >= DOWNLOAD_TRIES;

  /** Positions that list English files, none of which the agent has looked at. */
  private skippedEnglish(): VideoRef[] {
    const positions = new Map<string, ListedFile[]>();
    for (const entry of this.files.values()) {
      if (entry.file.lang !== "eng") continue;
      const key = keyOf(entry.ref);
      positions.set(key, [...(positions.get(key) ?? []), entry]);
    }
    return [...positions.values()].flatMap((entries) => (entries[0] && !entries.some(this.isSettled) ? [entries[0].ref] : []));
  }

  /** English comes first, so any other answer has to wait until it was looked at. */
  private problemWithoutEnglish(): string | null {
    const skipped = this.skippedEnglish();
    if (skipped.length === 0) return null;
    // A movie has a single position, so there is none to name.
    const positions = skipped.flatMap((ref) => (isMovie(ref) ? [] : [`season ${ref.season} episode ${ref.episode}`]));
    const place = positions.length > 0 ? ` listed at ${positions.join(" and at ")}` : "";
    return `Inspect an English file${place} before giving up on English. If a download fails, try it once more.`;
  }

  private problemWithNone(): string | null {
    const others = [...this.files.values()].filter(({ file }) => file.lang !== "eng" && file.lang !== "heb");
    if (others.length > 0 && !others.some(this.isSettled)) return "Inspect a file in another language before giving up.";
    return this.problemWithoutEnglish();
  }

  /** Returns what is wrong with a choice, or null. */
  problemWith({ outcome, source, kitsuId, fileId, evidence }: Choice): string | null {
    if (outcome === "no_subtitles") return this.problemWithNone();
    if (outcome !== "found") return null;
    if (!source || !fileId || !evidence) {
      return 'The outcome "found" needs a source, fileId and evidence.';
    }
    const entry = this.files.get(fileId);
    if (!entry) return `File ${fileId} is not in any list you have asked for.`;
    const { lang } = entry.file;
    if (lang === "heb") return `File ${fileId} is already Hebrew. Choose the language to translate from.`;
    const problem = lang === "eng" ? null : this.problemWithoutEnglish();
    if (problem) return problem;
    if (keyOf(entry.ref) !== keyOf(source)) return `File ${fileId} is listed under ${keyOf(entry.ref)}.`;
    if (kitsuId !== null && !this.kitsuIds.has(kitsuId)) {
      return `No search returned the Kitsu id ${kitsuId}. Give the exact id of a Kitsu result, or null.`;
    }
    const cues = this.inspected.get(fileId);
    if (!cues) return "Inspect the file before choosing it.";
    if (cues.length < MIN_CUES) return `File ${fileId} has only ${cues.length} cues, too few for ${isMovie(entry.ref) ? "a movie" : "an episode"}.`;
    return null;
  }

  private cuesOf(file: SubtitleFile): Promise<Cue[]> {
    const pending = this.downloads.get(file.id) ?? this.source.download(file).then(parseSrt);
    this.downloads.set(file.id, pending);
    // A failure may be temporary, so the next request downloads again.
    pending.catch(() => this.downloads.delete(file.id));
    return pending;
  }
}

/** Finds the subtitle file to translate from: English, or another language when the episode has no usable English. */
export async function locate(ctx: AgentContext, source: SubtitleSource, chosen: Episode): Promise<LocatedFiles> {
  const { title, target } = chosen;
  const listed = await source.listEpisodes(target.imdb, target.season);
  const known = listed.find(({ episode }) => episode === target.episode);
  if (!known) throw new RunStopped("no_match", `The catalog does not list ${videoName(chosen)}.`);
  const library = new SourceLibrary(source);

  const result = await runToolAgent(ctx, {
    agent: "locate",
    system: locatePrompt.text,
    input: `Find subtitles to translate from for this episode:\n${JSON.stringify({ title, imdb: target.imdb, ...known })}`,
    maxSteps: MAX_STEPS,
    maxTokens: MAX_TOKENS,
    tools: [
      defineTool({
        name: "search_series",
        description: "Searches Cinemeta (IMDb ids) and Kitsu for a series name.",
        schema: z.object({ title: z.string() }),
        run: ({ title }) => library.searchSeries(title),
      }),
      defineTool({
        name: "list_episodes",
        description: "Lists the episodes of one season in the Stremio catalog.",
        schema: episodeRefSchema.pick({ imdb: true, season: true }),
        run: ({ imdb, season }) => library.listEpisodes(imdb, season),
      }),
      defineTool({
        name: "list_subtitles",
        description: "Lists subtitle files in every language at one position in the subtitle library.",
        schema: episodeRefSchema,
        run: (ref) => library.listSubtitles(ref),
      }),
      defineTool({
        name: "inspect_subtitle",
        description: "Shows the start and end of a listed file, its length and its agreement with other languages.",
        schema: z.object({ fileId: z.string() }),
        run: ({ fileId }) => library.inspect(fileId),
      }),
    ],
    submit: {
      name: "submit_choice",
      description: 'Ends the search. For "no_match" and "no_subtitles", unknown fields are null.',
      schema: choice,
      check: (value) => library.problemWith(value),
    },
  });

  const { outcome, explanation, source: filedAt, fileId, evidence, kitsuId } = result;
  if (outcome !== "found") {
    throw library.isUnreachable
      ? new RunStopped("provider_error", LIBRARY_IS_DOWN)
      : new RunStopped(outcome, explanation);
  }
  if (!filedAt || !fileId || !evidence) throw new Error("An incomplete choice was accepted");
  return {
    located: {
      title,
      target,
      source: filedAt,
      kitsuId,
      fileId,
      fileName: library.nameOf(fileId),
      lang: library.languageOf(fileId),
      evidence: { status: evidence, detail: explanation },
    },
    base: library.chosen(fileId),
    refs: await library.references(fileId),
  };
}

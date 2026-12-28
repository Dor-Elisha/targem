import { z } from "zod";
import { findOffset } from "../align";
import { RunStopped } from "../errors";
import type { AgentContext, SubtitleFile, SubtitleSource } from "../ports";
import { locatePrompt } from "../prompts/locate";
import { parseSrt } from "../srt";
import { defineTool, runToolAgent } from "../tool-agent";
import { LANGS, type Cue, type EpisodeRef, type Lang } from "../types";

const MAX_STEPS = 12;
const MAX_TOKENS = 8000;
const MIN_CUES = 20;
const SAMPLE_START = 15;
const SAMPLE_END = 5;

const episodeRef = z.object({
  imdb: z.string().describe("IMDb id, such as tt1234567"),
  season: z.number().int(),
  episode: z.number().int(),
});

const choice = z.object({
  outcome: z.enum(["found", "no_match", "no_english"]),
  explanation: z.string(),
  title: z.string().nullable().describe("The series name in the catalog"),
  target: episodeRef.nullable().describe("The episode in the Stremio catalog"),
  source: episodeRef.nullable().describe("Where the subtitle library files it"),
  kitsuId: z.string().nullable(),
  fileId: z.string().nullable(),
  evidence: z.enum(["confirmed", "unverified"]).nullable(),
});
type Choice = z.infer<typeof choice>;

export type Located = {
  title: string;
  target: EpisodeRef;
  source: EpisodeRef;
  kitsuId: string | null;
  fileId: string;
  evidence: { status: "confirmed" | "unverified"; detail: string };
};
export type References = Partial<Record<Lang, Cue[]>>;
export type LocatedFiles = { located: Located; base: Cue[]; refs: References };

export const hasEpisodeNumber = (input: string): boolean => /\d/.test(input);

const keyOf = ({ imdb, season, episode }: EpisodeRef) => `${imdb}:${season}:${episode}`;

/** Remembers what the agent has looked at, so its choice can be checked against facts. */
class Library {
  private readonly episodes = new Set<string>();
  private readonly files = new Map<string, { file: SubtitleFile; ref: EpisodeRef; siblings: SubtitleFile[] }>();
  private readonly downloads = new Map<string, Promise<Cue[]>>();
  private readonly inspected = new Map<string, Cue[]>();

  constructor(private readonly source: SubtitleSource) {}

  async listEpisodes(imdb: string, season: number): Promise<string> {
    const episodes = await this.source.listEpisodes(imdb, season);
    for (const { episode } of episodes) this.episodes.add(keyOf({ imdb, season, episode }));
    return episodes.length > 0 ? JSON.stringify(episodes) : "The catalog lists no episodes for that season.";
  }

  async listSubtitles(ref: EpisodeRef): Promise<string> {
    const files = await this.source.listSubtitles(ref);
    for (const file of files) this.files.set(file.id, { file, ref, siblings: files });
    if (files.length === 0) return "There are no subtitles at that position.";
    return JSON.stringify(files.map(({ id, lang, fileName }) => ({ fileId: id, lang, fileName })));
  }

  async inspect(fileId: string): Promise<string> {
    const entry = this.files.get(fileId);
    if (!entry) throw new Error("That file is not in any list you have asked for.");
    const cues = await this.cuesOf(entry.file);
    this.inspected.set(fileId, cues);
    if (cues.length === 0) return "This is not a readable SRT file.";

    const references = await this.references(fileId);
    const agreement = LANGS.flatMap((lang) => {
      const ref = references[lang];
      return ref ? [`${lang} ${Math.round(findOffset(cues, ref).match * 100)}%`] : [];
    });
    const tail = Math.max(SAMPLE_START, cues.length - SAMPLE_END);
    const text = (sample: Cue[]) => sample.map((cue) => cue.lines.join(" / ")).join("\n");
    return [
      `${cues.length} cues. Timing agreement with references: ${agreement.join(", ") || "no references"}.`,
      `<subtitle_data>\n${text(cues.slice(0, SAMPLE_START))}\n…\n${text(cues.slice(tail))}\n</subtitle_data>`,
    ].join("\n");
  }

  /** The first readable file of every other language filed with this one. */
  async references(fileId: string): Promise<References> {
    const siblings = this.files.get(fileId)?.siblings ?? [];
    const found = await Promise.all(
      LANGS.filter((lang) => lang !== "eng").map(async (lang) => {
        const file = siblings.find((sibling) => sibling.lang === lang);
        const cues = file ? await this.cuesOf(file).catch(() => []) : [];
        return cues.length >= MIN_CUES ? [[lang, cues] as const] : [];
      }),
    );
    return Object.fromEntries(found.flat());
  }

  chosen(fileId: string): Cue[] {
    return this.inspected.get(fileId) ?? [];
  }

  /** Returns what is wrong with a choice, or null. */
  problemWith({ outcome, title, target, source, fileId, evidence }: Choice): string | null {
    if (outcome !== "found") return null;
    if (!title || !target || !source || !fileId || !evidence) {
      return 'The outcome "found" needs a title, target, source, fileId and evidence.';
    }
    const entry = this.files.get(fileId);
    if (!entry) return `File ${fileId} is not in any list you have asked for.`;
    if (entry.file.lang !== "eng") return `File ${fileId} is not English.`;
    if (keyOf(entry.ref) !== keyOf(source)) return `File ${fileId} is listed under ${keyOf(entry.ref)}.`;
    if (!this.episodes.has(keyOf(target))) {
      return `Episode ${keyOf(target)} is not in the catalog lists you have asked for.`;
    }
    const cues = this.inspected.get(fileId);
    if (!cues) return "Inspect the file before choosing it.";
    if (cues.length < MIN_CUES) return `File ${fileId} has only ${cues.length} cues, too few for an episode.`;
    return null;
  }

  private cuesOf(file: SubtitleFile): Promise<Cue[]> {
    const pending = this.downloads.get(file.id) ?? this.source.download(file).then(parseSrt);
    this.downloads.set(file.id, pending);
    return pending;
  }
}

/** Finds the requested episode in the catalog and an English subtitle file that belongs to it. */
export async function locate(ctx: AgentContext, source: SubtitleSource, input: string): Promise<LocatedFiles> {
  const library = new Library(source);

  const result = await runToolAgent(ctx, {
    agent: "locate",
    system: locatePrompt.text,
    input: `Find this episode: ${input}`,
    maxSteps: MAX_STEPS,
    maxTokens: MAX_TOKENS,
    tools: [
      defineTool({
        name: "search_series",
        description: "Searches Cinemeta (IMDb ids) and Kitsu for a series name.",
        schema: z.object({ title: z.string() }),
        run: async ({ title }) => {
          const hits = await source.searchSeries(title);
          return hits.length > 0 ? JSON.stringify(hits) : "No series has that name.";
        },
      }),
      defineTool({
        name: "list_episodes",
        description: "Lists the episodes of one season in the Stremio catalog.",
        schema: episodeRef.pick({ imdb: true, season: true }),
        run: ({ imdb, season }) => library.listEpisodes(imdb, season),
      }),
      defineTool({
        name: "list_subtitles",
        description: "Lists subtitle files in every language at one position in the subtitle library.",
        schema: episodeRef,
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
      description: 'Ends the search. For "no_match" and "no_english", unknown fields are null.',
      schema: choice,
      check: (value) => library.problemWith(value),
    },
  });

  const { outcome, explanation, title, target, source: filedAt, fileId, evidence, kitsuId } = result;
  if (outcome !== "found") throw new RunStopped(outcome, explanation);
  if (!title || !target || !filedAt || !fileId || !evidence) throw new Error("An incomplete choice was accepted");
  return {
    located: { title, target, source: filedAt, kitsuId, fileId, evidence: { status: evidence, detail: explanation } },
    base: library.chosen(fileId),
    refs: await library.references(fileId),
  };
}

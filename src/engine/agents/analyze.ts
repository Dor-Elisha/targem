import { z } from "zod";
import { ask } from "../ask";
import { coverageProblem } from "../coverage";
import { RunStopped } from "../errors";
import { additionsSchema, genderSchema, mergeAdditions, type Glossary } from "../glossary";
import { divide, type Part } from "../parts";
import type { AgentContext } from "../ports";
import { analyzePrompt } from "../prompts/analyze";
import { systemFor } from "../prompts/source-language";
import { renderCues } from "../render";
import { langSchema, type AlignedCue } from "../types";

const MAX_CUES = 1200;
const MAX_MOVIE_CUES = 4000;
/** One answer takes about half a second for each cue, and a hosted request may last five minutes. */
const PART_CUES = 200;
const MAX_TOKENS = 96_000;

const cueAnalysisSchema = z.object({
  cue: z.number().int(),
  speaker: z.string().nullable(),
  addressee: z.string().nullable(),
  about: z.string().nullable(),
  speakerGender: genderSchema,
  addresseeGender: genderSchema,
  confidence: z.enum(["high", "low"]),
  meaning: z.string().nullable().describe("The correct reading when the English is wrong, otherwise null"),
});
const answerSchema = z.object({
  originalLanguage: langSchema.nullable().describe("The language the series was made in, or null when it is another one"),
  scenes: z.array(z.object({ first: z.number().int(), last: z.number().int(), summary: z.string() })),
  cues: z.array(cueAnalysisSchema),
  additions: additionsSchema,
});
const sourceIsOriginal = z.boolean().describe("Whether the series was made in the language of the source");
/** Asked only about a source that is not English, whose language may have no code in `originalLanguage`. */
const otherAnswerSchema = answerSchema.extend({ sourceIsOriginal });
export const analysisSchema = answerSchema.extend({ sourceIsOriginal: sourceIsOriginal.optional() });

export type CueAnalysis = z.infer<typeof cueAnalysisSchema>;
export type Analysis = z.infer<typeof analysisSchema>;

/** The aligned subtitles, the language they are in and what is known about the series. An episode unless it says otherwise. */
export type AnalysisInput = { cues: AlignedCue[]; lang: string; glossary: Glossary; isMovie?: boolean };

/** Lets the caller store each part, so an interrupted analysis does not start over. */
type Save = (name: string, work: () => Promise<Analysis>) => Promise<Analysis>;

/** Divides a file into the fewest parts of similar size. */
export const analysisParts = (cueCount: number): Part[] => divide(cueCount, PART_CUES);

function sceneProblem(scenes: Analysis["scenes"], part: Part): string | null {
  let next = part.first;
  for (const [i, { first, last }] of scenes.entries()) {
    if (first !== next) return `Scene ${i + 1} must start at cue ${next}, not ${first}.`;
    if (last < first) return `Scene ${i + 1} must end at cue ${first} or later.`;
    next = last + 1;
  }
  return next === part.last + 1 ? null : `The last scene must end at cue ${part.last}.`;
}

function partRequest({ first, last }: Part, before: Analysis | null, isMovie: boolean): string {
  const request = `This ${isMovie ? "movie" : "episode"} is long, so it is analyzed in parts. Read all of it, then answer only for cues ${first} to ${last}. The scenes cover exactly these cues.`;
  if (!before) return request;
  const { originalLanguage, sourceIsOriginal, scenes, additions } = before;
  return `${request}\nFound in the earlier parts. Keep the same names and spelling, and do not list these additions again:\n${JSON.stringify({ originalLanguage, sourceIsOriginal, scenes, additions })}`;
}

function join(before: Analysis | null, next: Analysis): Analysis {
  if (!before) return next;
  return {
    originalLanguage: before.originalLanguage,
    sourceIsOriginal: before.sourceIsOriginal,
    scenes: [...before.scenes, ...next.scenes],
    cues: [...before.cues, ...next.cues],
    additions: mergeAdditions(before.additions, next.additions),
  };
}

/** Works out scenes, speakers, genders and new terms before any line is translated. */
export async function analyze(
  ctx: AgentContext,
  { cues, lang, glossary, isMovie = false }: AnalysisInput,
  save: Save = (_, work) => work(),
): Promise<Analysis> {
  if (cues.length > (isMovie ? MAX_MOVIE_CUES : MAX_CUES)) {
    throw new RunStopped("file_errors", `This file is too long for one ${isMovie ? "movie" : "episode"}`);
  }
  const parts = analysisParts(cues.length);
  const known = `Glossary:\n${JSON.stringify(glossary)}`;
  const subtitles = `<subtitle_data>\n${renderCues(cues, lang)}\n</subtitle_data>`;

  const analyzePart = (part: Part, before: Analysis | null) =>
    ask(ctx, {
      agent: "analyze",
      system: systemFor(analyzePrompt, { lang, isMovie }),
      content:
        parts.length === 1
          ? [
              { type: "text", text: known },
              { type: "text", text: subtitles },
            ]
          : [
              { type: "text", text: known },
              { type: "text", text: subtitles, endsSharedPrefix: true },
              { type: "text", text: partRequest(part, before, isMovie) },
            ],
      schema: lang === "eng" ? answerSchema : otherAnswerSchema,
      maxTokens: MAX_TOKENS,
      check: (analysis) => {
        const indexes = cues.slice(part.first - 1, part.last).map((cue) => cue.index);
        const problems = [
          coverageProblem(indexes, analysis.cues.map((cue) => cue.cue)),
          sceneProblem(analysis.scenes, part),
        ].filter((problem) => problem !== null);
        return problems.length > 0 ? problems.join(" ") : null;
      },
    });

  let result: Analysis | null = null;
  for (const [i, part] of parts.entries()) {
    const before: Analysis | null = result;
    const work = () => analyzePart(part, before);
    result = join(before, parts.length === 1 ? await work() : await save(`analyze-${i + 1}`, work));
  }
  if (!result) throw new RunStopped("no_subtitles", "The subtitles have no lines.");
  return result;
}

import { z } from "zod";
import { ask } from "../ask";
import { coverageProblem } from "../coverage";
import { RunStopped } from "../errors";
import { additionsSchema, genderSchema, type Glossary } from "../glossary";
import type { AgentContext } from "../ports";
import { analyzePrompt } from "../prompts/analyze";
import { LANGS, type AlignedCue } from "../types";

const MAX_CUES = 1200;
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
export const analysisSchema = z.object({
  scenes: z.array(z.object({ first: z.number().int(), last: z.number().int(), summary: z.string() })),
  cues: z.array(cueAnalysisSchema),
  additions: additionsSchema,
});

export type CueAnalysis = z.infer<typeof cueAnalysisSchema>;
export type Analysis = z.infer<typeof analysisSchema>;

function clock(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(tenths / 600))}:${pad(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
}

/** One line for each cue: number, start time and the text in every language. */
export function renderCues(cues: AlignedCue[]): string {
  return cues
    .map((cue) => {
      const texts = LANGS.flatMap((lang) => {
        const lines = lang === "eng" ? cue.lines : cue.refs[lang];
        return lines ? [`${lang.toUpperCase()} ${lines.join(" | ")}`] : [];
      });
      return `#${cue.index} ${clock(cue.startMs)} ${texts.join(" / ")}`;
    })
    .join("\n");
}

function sceneProblem(scenes: Analysis["scenes"], lastCue: number): string | null {
  let next = 1;
  for (const [i, { first, last }] of scenes.entries()) {
    if (first !== next) return `Scene ${i + 1} must start at cue ${next}, not ${first}.`;
    if (last < first) return `Scene ${i + 1} must end at cue ${first} or later.`;
    next = last + 1;
  }
  return next === lastCue + 1 ? null : `The last scene must end at cue ${lastCue}.`;
}

/** Works out scenes, speakers, genders and new terms before any line is translated. */
export async function analyze(ctx: AgentContext, cues: AlignedCue[], glossary: Glossary): Promise<Analysis> {
  if (cues.length > MAX_CUES) throw new RunStopped("provider_error", "This file is too long for one episode");
  const indexes = cues.map((cue) => cue.index);

  return ask(ctx, {
    agent: "analyze",
    system: analyzePrompt.text,
    content: [
      { type: "text", text: `Glossary:\n${JSON.stringify(glossary)}` },
      { type: "text", text: `<subtitle_data>\n${renderCues(cues)}\n</subtitle_data>` },
    ],
    schema: analysisSchema,
    maxTokens: MAX_TOKENS,
    check: (analysis) => {
      const problems = [
        coverageProblem(indexes, analysis.cues.map((cue) => cue.cue)),
        sceneProblem(analysis.scenes, cues.length),
      ].filter((problem) => problem !== null);
      return problems.length > 0 ? problems.join(" ") : null;
    },
  });
}

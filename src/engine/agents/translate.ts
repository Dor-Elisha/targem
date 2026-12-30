import { z } from "zod";
import { ask } from "../ask";
import { coverageProblem } from "../coverage";
import type { TextPart } from "../model";
import type { AgentContext } from "../ports";
import { systemFor } from "../prompts/source-language";
import { translatePrompt } from "../prompts/translate";
import { renderAnalysis, renderCues, renderHebrew } from "../render";
import type { ReviewIssue } from "../types";
import type { Analysis, AnalysisInput } from "./analyze";

const SCENE_MAX_TOKENS = 16_000;
const FIX_MAX_TOKENS = 32_000;

export const translatedCueSchema = z.object({
  cue: z.number().int(),
  lines: z.array(z.string()),
  confidence: z.enum(["high", "low"]),
  note: z.string().nullable(),
});
const answerSchema = z.object({ cues: z.array(translatedCueSchema) });

export type TranslatedCue = z.infer<typeof translatedCueSchema>;
export type TranslationInput = AnalysisInput & { analysis: Analysis };

const text = (value: string): TextPart => ({ type: "text", text: value });

export function contextBlocks({ analysis, glossary }: TranslationInput): TextPart[] {
  return [text(`Glossary:\n${JSON.stringify(glossary)}`), text(`Analysis:\n${renderAnalysis(analysis)}`)];
}

async function askForCues(
  ctx: AgentContext,
  input: Pick<TranslationInput, "lang" | "isMovie">,
  content: TextPart[],
  expected: number[],
  maxTokens: number,
): Promise<TranslatedCue[]> {
  const { cues } = await ask(ctx, {
    agent: "translate",
    system: systemFor(translatePrompt, input),
    content,
    schema: answerSchema,
    maxTokens,
    check: (answer) => coverageProblem(expected, answer.cues.map((cue) => cue.cue)),
  });
  return cues;
}

/**
 * Translates one scene, given the Hebrew of the scenes before it.
 * Each request starts with the whole context of the previous one, so most of it is read from the cache.
 */
export async function translateScene(
  ctx: AgentContext,
  input: TranslationInput,
  scene: number,
  done: TranslatedCue[][],
): Promise<TranslatedCue[]> {
  const range = input.analysis.scenes[scene];
  if (!range) throw new Error(`There is no scene ${scene}`);
  const cues = input.cues.filter(({ index }) => index >= range.first && index <= range.last);

  const shared = [
    ...contextBlocks(input),
    ...done.map((lines, i) => text(`Hebrew of scene ${i + 1}:\n${renderHebrew(lines)}`)),
  ];
  const content = [
    ...shared.map((block, i): TextPart =>
      i === shared.length - 1 ? { ...block, endsSharedPrefix: true } : block,
    ),
    text(
      `Translate scene ${scene + 1}, cues ${range.first} to ${range.last}.\n<subtitle_data>\n${renderCues(cues, input.lang)}\n</subtitle_data>`,
    ),
  ];
  return askForCues(ctx, input, content, cues.map((cue) => cue.index), SCENE_MAX_TOKENS);
}

/** Writes new versions of the cues that have issues, and of no other cue. */
export async function fixCues(
  ctx: AgentContext,
  input: TranslationInput,
  current: TranslatedCue[],
  issues: ReviewIssue[],
): Promise<TranslatedCue[]> {
  const affected = new Set(issues.map((issue) => issue.cue));
  const cues = input.cues.filter((cue) => affected.has(cue.index));
  if (cues.length === 0) return [];
  const problems = issues.map(
    ({ cue, kind, reason, suggestion }) =>
      `#${cue} ${kind}: ${reason}${suggestion ? ` Suggestion: ${suggestion}` : ""}`,
  );
  const content = [
    ...contextBlocks(input),
    text(`The Hebrew so far:\n${renderHebrew(current)}`),
    text(`The source of the cues to correct:\n<subtitle_data>\n${renderCues(cues, input.lang)}\n</subtitle_data>`),
    text(`Correct these cues and no others:\n${problems.join("\n")}`),
  ];
  return askForCues(ctx, input, content, cues.map((cue) => cue.index), FIX_MAX_TOKENS);
}

export function replaceCues(lines: TranslatedCue[], fixes: TranslatedCue[]): TranslatedCue[] {
  const fixed = new Map(fixes.map((fix) => [fix.cue, fix]));
  return lines.map((line) => fixed.get(line.cue) ?? line);
}

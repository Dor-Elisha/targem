import { z } from "zod";
import { ask } from "../ask";
import type { AgentContext } from "../ports";
import { reviewPrompt } from "../prompts/review";
import { languageName, renderCues, renderHebrew } from "../render";
import type { ReviewIssue } from "../types";
import { contextBlocks, type TranslatedCue, type TranslationInput } from "./translate";

const MAX_TOKENS = 32_000;

export const reviewIssueSchema: z.ZodType<ReviewIssue> = z.object({
  cue: z.number().int(),
  kind: z.enum(["gender", "meaning", "term", "wording", "readability"]),
  severity: z.enum(["high", "medium", "low"]),
  reason: z.string(),
  suggestion: z.string().nullable(),
});

const sourceTitle = (lang: string) =>
  lang === "eng" ? "The source:" : `The source, ${languageName(lang)} first in every cue:`;

/** Reads the finished Hebrew as a viewer would, then checks it against the analysis and the source. */
export async function review(
  ctx: AgentContext,
  input: TranslationInput,
  current: TranslatedCue[],
  round: number,
): Promise<ReviewIssue[]> {
  const { issues } = await ask(ctx, {
    agent: "review",
    system: reviewPrompt.text,
    content: [
      { type: "text", text: `The Hebrew subtitles:\n${renderHebrew(current)}` },
      ...contextBlocks(input),
      { type: "text", text: `${sourceTitle(input.lang)}\n<subtitle_data>\n${renderCues(input.cues, input.lang)}\n</subtitle_data>` },
    ],
    schema: z.object({ issues: z.array(reviewIssueSchema) }),
    maxTokens: MAX_TOKENS,
  });
  const known = new Set(current.map((line) => line.cue));
  const relevant = issues.filter((issue) => known.has(issue.cue));
  ctx.emit({ type: "review", round, issues: relevant });
  return relevant;
}

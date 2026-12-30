import { z } from "zod";
import { ask } from "../ask";
import type { TextPart } from "../model";
import { divide, type Part } from "../parts";
import type { AgentContext } from "../ports";
import { withMovieNote } from "../prompts/movie";
import { reviewPrompt } from "../prompts/review";
import { languageName, renderCues, renderHebrew } from "../render";
import type { ReviewIssue } from "../types";
import { contextBlocks, type TranslatedCue, type TranslationInput } from "./translate";

const MAX_TOKENS = 32_000;
/** The longest movie that is reviewed in one request. */
const PART_CUES = 500;

export const reviewIssueSchema: z.ZodType<ReviewIssue> = z.object({
  cue: z.number().int(),
  kind: z.enum(["gender", "meaning", "term", "wording", "readability"]),
  severity: z.enum(["high", "medium", "low"]),
  reason: z.string(),
  suggestion: z.string().nullable(),
});

const sourceTitle = (lang: string) =>
  lang === "eng" ? "The source:" : `The source, ${languageName(lang)} first in every cue:`;

/** Lets the caller store each part, so an interrupted review does not start over. */
type Save = (part: number, work: () => Promise<ReviewIssue[]>) => Promise<ReviewIssue[]>;

/** Every request holds all of the Hebrew and the analysis. Without a part it also holds the whole source. */
async function askAbout(ctx: AgentContext, input: TranslationInput, current: TranslatedCue[], part?: Part): Promise<ReviewIssue[]> {
  const cues = part ? input.cues.slice(part.first - 1, part.last) : input.cues;
  const source = `${sourceTitle(input.lang)}\n<subtitle_data>\n${renderCues(cues, input.lang)}\n</subtitle_data>`;
  const shared: TextPart[] = [{ type: "text", text: `The Hebrew subtitles:\n${renderHebrew(current)}` }, ...contextBlocks(input)];
  const content: TextPart[] = part
    ? [
        ...shared.map((block, i): TextPart => (i === shared.length - 1 ? { ...block, endsSharedPrefix: true } : block)),
        {
          type: "text",
          text: `This movie is long, so it is reviewed in parts. Read all of the Hebrew, then report only problems in cues ${part.first} to ${part.last}.\n${source}`,
        },
      ]
    : [...shared, { type: "text", text: source }];
  const { issues } = await ask(ctx, {
    agent: "review",
    system: withMovieNote(reviewPrompt.text, input.isMovie),
    content,
    schema: z.object({ issues: z.array(reviewIssueSchema) }),
    maxTokens: MAX_TOKENS,
  });
  const known = new Set(part ? cues.map(({ index }) => index) : current.map(({ cue }) => cue));
  return issues.filter((issue) => known.has(issue.cue));
}

/** Reads the finished Hebrew as a viewer would, then checks it against the analysis and the source. A long movie is checked in parts. */
export async function review(
  ctx: AgentContext,
  input: TranslationInput,
  current: TranslatedCue[],
  round: number,
  save: Save = (_, work) => work(),
): Promise<ReviewIssue[]> {
  const issues: ReviewIssue[] = [];
  if (input.isMovie && input.cues.length > PART_CUES) {
    for (const [i, part] of divide(input.cues.length, PART_CUES).entries()) {
      issues.push(...(await save(i + 1, () => askAbout(ctx, input, current, part))));
    }
  } else {
    issues.push(...(await askAbout(ctx, input, current)));
  }
  ctx.emit({ type: "review", round, issues });
  return issues;
}

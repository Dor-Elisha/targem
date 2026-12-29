import { analyze } from "@/engine/agents/analyze";
import { review } from "@/engine/agents/review";
import { fixCues, replaceCues, translateScene, type TranslatedCue } from "@/engine/agents/translate";
import { RunStopped } from "@/engine/errors";
import { mergeGlossary } from "@/engine/glossary";
import { REVIEW_ROUNDS } from "@/engine/pipeline";
import type { AgentContext } from "@/engine/ports";
import { SOURCE_LANG, type EvalCase, type EvalCategory } from "./cases";
import { judgeNaturalness } from "./judge";
import { maxScore, scoreCase, type Score } from "./score";

export type CaseResult = Score & { id: string; category: EvalCategory; naturalness: number | null };
export type Evaluation = { results: CaseResult[]; isComplete: boolean };
type Options = { withReview: boolean };

async function translateCase(ctx: AgentContext, testCase: EvalCase, { withReview }: Options): Promise<TranslatedCue[]> {
  const { cues, glossary } = testCase;
  const analysis = await analyze(ctx, { cues, lang: SOURCE_LANG, glossary });
  const input = { cues, lang: SOURCE_LANG, analysis, glossary: mergeGlossary(glossary, analysis.additions).glossary };
  const scenes: TranslatedCue[][] = [];
  for (const scene of analysis.scenes.keys()) scenes.push(await translateScene(ctx, input, scene, scenes));

  let lines = scenes.flat();
  for (let round = 1; withReview && round <= REVIEW_ROUNDS; round++) {
    const issues = await review(ctx, input, lines, round);
    if (issues.length === 0) break;
    lines = replaceCues(lines, await fixCues(ctx, input, lines, issues));
  }
  return lines;
}

/** An answer that cannot be used costs the case its points. Anything else ends the whole evaluation. */
const isBadAnswer = (error: unknown) =>
  error instanceof RunStopped && (error.reason === "bad_model_output" || error.reason === "refused");

async function evaluateCase(ctx: AgentContext, testCase: EvalCase, options: Options): Promise<CaseResult> {
  const { id, category } = testCase;
  try {
    const output = await translateCase(ctx, testCase, options);
    const naturalness = await judgeNaturalness(ctx, testCase, output).catch((error: unknown) => {
      if (isBadAnswer(error)) return null;
      throw error;
    });
    return { id, category, ...scoreCase(testCase, output), naturalness };
  } catch (error) {
    if (!isBadAnswer(error)) throw error;
    const failures = [(error as RunStopped).message];
    return { id, category, passed: 0, total: maxScore(testCase), failures, naturalness: null };
  }
}

export async function evaluate(ctx: AgentContext, cases: EvalCase[], options: Options): Promise<Evaluation> {
  const results: CaseResult[] = [];
  for (const testCase of cases) {
    try {
      results.push(await evaluateCase(ctx, testCase, options));
    } catch (error) {
      if (!(error instanceof RunStopped)) throw error;
      console.error(`Stopped at ${testCase.id}: ${error.message}`);
      return { results, isComplete: false };
    }
  }
  return { results, isComplete: true };
}

import type { TranslatedCue } from "@/engine/agents/translate";
import { buildSrt } from "@/engine/file-rules";
import type { EvalCase } from "./cases";

export type Score = { passed: number; total: number; failures: string[] };

const normalize = (text: string) => text.replace(/['’]/g, "׳").replace(/\s+/g, " ");

/** Looks for whole words, also behind attached prefixes. `\b` knows only Latin letters, so the edges are spelled out. */
function contains(text: string, phrase: string): boolean {
  const escaped = normalize(phrase).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,3}${escaped}(?!\\p{L})`, "u").test(normalize(text));
}

export const maxScore = (testCase: EvalCase) => testCase.expect.length + 1;

/** One point for each expectation, and one for a file that could be uploaded. */
export function scoreCase(testCase: EvalCase, output: TranslatedCue[]): Score {
  const failures: string[] = [];
  for (const { cue, anyOf, noneOf } of testCase.expect) {
    const text = output.find((line) => line.cue === cue)?.lines.join(" ");
    const forbidden = noneOf.filter((phrase) => contains(text ?? "", phrase));
    if (text === undefined) failures.push(`cue ${cue} is missing`);
    else if (forbidden.length > 0) failures.push(`cue ${cue} must not say ${forbidden.join(", ")}: ${text}`);
    else if (anyOf.length > 0 && !anyOf.some((phrase) => contains(text, phrase))) {
      failures.push(`cue ${cue} should say ${anyOf.join(" or ")}: ${text}`);
    }
  }
  const file = buildSrt(testCase.cues, output);
  if (!file.ok) failures.push(`unusable file: ${file.errors.map(({ cue, rule }) => `${rule} in cue ${cue}`).join(", ")}`);
  const total = maxScore(testCase);
  return { passed: total - failures.length, total, failures };
}

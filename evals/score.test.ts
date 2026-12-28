import path from "node:path";
import { expect, it } from "vitest";
import type { TranslatedCue } from "@/engine/agents/translate";
import { buildCase, loadCases, type EvalCase } from "./cases";
import { scoreCase } from "./score";

const testCase = (anyOf: string[], noneOf: string[]): EvalCase =>
  buildCase("addressee-gender", { id: "x", cues: [{ eng: "Are you ready?" }], expect: [{ cue: 1, anyOf, noneOf }] });
const says = (...lines: string[]): TranslatedCue[] => [{ cue: 1, lines, confidence: "high", note: null }];

it("needs one of the expected forms and none of the forbidden ones", () => {
  const subject = testCase(["מוכנה", "ערוכה"], ["מוכן"]);
  expect(scoreCase(subject, says("את מוכנה?"))).toEqual({ passed: 2, total: 2, failures: [] });
  expect(scoreCase(subject, says("אתה מוכן?"))).toMatchObject({ passed: 1, total: 2 });
  expect(scoreCase(subject, says("מוכנה או מוכן?")).passed).toBe(1);
  expect(scoreCase(subject, says("קדימה?")).passed).toBe(1);
});

it("requires nothing when no form is expected", () => {
  expect(scoreCase(testCase([], ["אתה"]), says("מי שם?")).passed).toBe(2);
});

it("matches whole Hebrew words", () => {
  expect(scoreCase(testCase(["צריך"], []), says("אני צריכה")).passed).toBe(1);
  expect(scoreCase(testCase(["צריך"], []), says("אני צריך!")).passed).toBe(2);
  expect(scoreCase(testCase([], ["שב"]), says("שבי כאן")).passed).toBe(2);
});

it("sees a word behind attached prefixes", () => {
  expect(scoreCase(testCase([], ["אתה"]), says("ידעתי שאתה כאן")).passed).toBe(1);
  expect(scoreCase(testCase(["יער"], []), says("הלכנו ליער")).passed).toBe(2);
  expect(scoreCase(testCase([], ["דודה"]), says("הדודה שלי")).passed).toBe(1);
});

it("matches a phrase across display lines and either form of geresh", () => {
  expect(scoreCase(testCase(["גילדת הפנסים"], []), says("גילדת", "הפנסים")).passed).toBe(2);
  expect(scoreCase(testCase(["ג׳ורה"], []), says("ג'ורה")).passed).toBe(2);
});

it("counts a file that cannot be used, and a missing cue, as failures", () => {
  const subject = testCase([], ["אתה"]);
  expect(scoreCase(subject, says("שָׁלוֹם"))).toMatchObject({ passed: 1, failures: [expect.stringContaining("niqqud")] });
  expect(scoreCase(subject, [])).toMatchObject({ passed: 0, total: 2 });
});

it("has valid cases in every category", async () => {
  const cases = await loadCases(path.join(import.meta.dirname, "cases"));
  const perCategory = Object.groupBy(cases, (c) => c.category);
  expect(Object.fromEntries(Object.entries(perCategory).map(([name, list]) => [name, list.length]))).toEqual({
    "speaker-gender": 5,
    "addressee-gender": 6,
    group: 3,
    "name-as-word": 3,
    "glossary-term": 4,
    "wrong-english": 4,
    "split-sentence": 2,
    "unknown-gender": 3,
    "english-original": 3,
  });
  expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
});

it("rejects an expectation about a cue that is not there", () => {
  const broken = { id: "x", cues: [{ eng: "Hi" }], expect: [{ cue: 2, anyOf: [], noneOf: [] }] };
  expect(() => buildCase("group", broken)).toThrow("x expects something of cue 2");
});

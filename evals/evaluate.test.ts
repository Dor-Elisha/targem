import { expect, it } from "vitest";
import { textReply, type FakeReply } from "@/providers/fake/fakes";
import { testContext } from "@tests/fixtures/context";
import { analysisOf, hebrewFor } from "@tests/fixtures/episode";
import { buildCase } from "./cases";
import { evaluate } from "./evaluate";
import { compareReports, summarize } from "./report";

const testCase = buildCase("group", {
  id: "one",
  cues: [{ eng: "Ready?" }],
  expect: [{ cue: 1, anyOf: ["מוכנים"], noneOf: [] }],
});
const analysis = textReply(analysisOf(testCase.cues));
const says = (line: string) => textReply({ cues: [{ ...hebrewFor(1, 1)[0], lines: [line] }] });
const issue = { cue: 1, kind: "gender", severity: "high", reason: "A group", suggestion: null };
const judge = textReply({ score: 4, reason: "Fine" });
const script = (changes: Record<string, FakeReply[]>) => ({
  analyze: [analysis],
  translate: [says("מוכנים?")],
  review: [textReply({ issues: [] })],
  judge: [judge],
  ...changes,
});

it("scores the text after review, with the judge's opinion kept apart", async () => {
  const { ctx } = testContext(
    script({ translate: [says("מוכן?"), says("מוכנים?")], review: [textReply({ issues: [issue] }), textReply({ issues: [] })] }),
  );
  const { results, isComplete } = await evaluate(ctx, [testCase], { withReview: true });
  expect(results).toEqual([{ id: "one", category: "group", passed: 2, total: 2, failures: [], naturalness: 4 }]);
  expect(isComplete).toBe(true);
});

it("can leave the review out", async () => {
  const { ctx, model } = testContext(script({ review: [] }));
  await evaluate(ctx, [testCase], { withReview: false });
  expect(model.calls.map((call) => call.agent)).toEqual(["analyze", "translate", "judge"]);
});

it("gives no points for a case the model could not answer, and goes on", async () => {
  const { ctx } = testContext(script({ analyze: [textReply("{"), textReply("{"), analysis] }));
  const { results } = await evaluate(ctx, [testCase, { ...testCase, id: "two" }], { withReview: true });
  expect(results.map((r) => [r.id, r.passed, r.total])).toEqual([["one", 0, 2], ["two", 2, 2]]);
});

it("ends early when the budget runs out", async () => {
  const { ctx, model } = testContext(script({}), 0.01);
  await expect(evaluate(ctx, [testCase], { withReview: true })).resolves.toEqual({ results: [], isComplete: false });
  expect(model.calls).toEqual([]);
});

const report = (passed: number, costUsd: number) =>
  summarize({
    label: "a",
    withReview: true,
    isComplete: true,
    costUsd,
    results: [
      { id: "one", category: "group", passed, total: 4, failures: ["secret dialogue"], naturalness: 4 },
      { id: "two", category: "group", passed: 1, total: 1, failures: [], naturalness: null },
    ],
  });

it("adds up categories without storing any dialogue", () => {
  const summary = report(3, 0.5);
  expect(summary.categories).toEqual({ group: { passed: 4, total: 5 } });
  expect(summary.naturalness).toBe(4);
  expect(Object.keys(summary.promptVersions)).toEqual(["analyze", "translate", "review", "judge"]);
  expect(JSON.stringify(summary)).not.toContain("secret");
});

it("compares two reports", () => {
  expect(compareReports(report(2, 0.5), report(3, 0.6))).toEqual([
    "group: 60% → 80% (+20)",
    "all: 60% → 80% (+20)",
    "naturalness (graded by a model): 4.0 → 4.0",
    "cost: $0.50 → $0.60",
  ]);
});

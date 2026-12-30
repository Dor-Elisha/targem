import { expect, it } from "vitest";
import { partsOf } from "@/engine/model";
import type { ReviewIssue } from "@/engine/types";
import { textReply } from "@/providers/fake/fakes";
import { testContext } from "@tests/fixtures/context";
import { alignedCues, analysisOf, glossary, hebrewFor } from "@tests/fixtures/episode";
import { cue } from "@tests/fixtures/cues";
import { reviewPrompt } from "../prompts/review";
import { review } from "./review";

const input = { cues: alignedCues, lang: "eng", analysis: analysisOf(alignedCues), glossary };
const issue = (cue: number): ReviewIssue => ({ cue, kind: "wording", severity: "low", reason: "Stiff", suggestion: "אין מצב" });

it("drops issues about cues that do not exist and reports the round once", async () => {
  const { ctx, events } = testContext({ review: [textReply({ issues: [issue(4), issue(400)] })] });
  await expect(review(ctx, input, hebrewFor(1, 20), 2)).resolves.toEqual([issue(4)]);
  expect(events.filter((event) => event.type === "review")).toEqual([{ type: "review", round: 2, issues: [issue(4)] }]);
});

it("names a source that is not English", async () => {
  const { ctx, model } = testContext({ review: [textReply({ issues: [] })] });
  await review(ctx, { ...input, lang: "kor" }, hebrewFor(1, 20), 1);
  expect(partsOf(model.calls[0]?.request.messages[0]).at(-1)?.text).toContain("The source, Korean first in every cue:");
});

it("shows the plain Hebrew before anything else", async () => {
  const { ctx, model } = testContext({ review: [textReply({ issues: [] })] });
  await review(ctx, input, hebrewFor(1, 20), 1);
  const content = partsOf(model.calls[0]?.request.messages[0]);
  expect(content).toMatchObject([
    { text: expect.stringContaining("#1 שורה 1\n#2 שורה 2") },
    { text: expect.stringContaining("מירה") },
    { text: expect.stringContaining("Scene 1") },
    { text: expect.stringContaining("<subtitle_data>") },
  ]);
  expect(model.calls[0]?.request.maxTokens).toBe(32_000);
});

it("reviews a short movie in one request, like an episode", async () => {
  const { ctx, model } = testContext({ review: [textReply({ issues: [] })] });
  await review(ctx, { ...input, isMovie: true }, hebrewFor(1, 20), 1);
  expect(model.calls).toHaveLength(1);
});

it("never divides an episode", async () => {
  const cues = Array.from({ length: 900 }, (_, i) => ({ ...cue(i + 1, i * 1000, i * 1000 + 900, "x"), refs: {} }));
  const { ctx, model } = testContext({ review: [textReply({ issues: [issue(899)] })] });
  await expect(review(ctx, { ...input, cues }, hebrewFor(1, 900), 1)).resolves.toHaveLength(1);
  expect(model.calls).toHaveLength(1);
  expect(model.calls[0]?.request.system).toBe(reviewPrompt.text);
});

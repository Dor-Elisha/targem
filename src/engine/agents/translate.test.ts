import { expect, it } from "vitest";
import { partsOf, type ModelRequest } from "@/engine/model";
import type { ReviewIssue } from "@/engine/types";
import { textReply } from "@/providers/fake/fakes";
import { testContext } from "@tests/fixtures/context";
import { alignedCues, analysisOf, glossary, hebrewFor } from "@tests/fixtures/episode";
import { translatePrompt } from "../prompts/translate";
import { fixCues, translateScene } from "./translate";

const input = { cues: alignedCues, lang: "eng", analysis: analysisOf(alignedCues, [5, 12, 20]), glossary };
const scenes = [hebrewFor(1, 5), hebrewFor(6, 12), hebrewFor(13, 20)] as const;
const reply = (cues: ReturnType<typeof hebrewFor>) => textReply({ cues });
const issue = (cue: number): ReviewIssue => ({ cue, kind: "gender", severity: "high", reason: "Mira is a woman", suggestion: null });

const sentTo = (request: ModelRequest | undefined) => partsOf(request?.messages[0]);

it("translates only the cues of the scene", async () => {
  const { ctx, model } = testContext({ translate: [reply(scenes[1])] });
  await expect(translateScene(ctx, input, 1, [scenes[0]])).resolves.toEqual(scenes[1]);
  const source = sentTo(model.calls[0]?.request).at(-1)?.text;
  expect(source).toContain("#6 ");
  expect(source).toContain("#12 ");
  expect(source).not.toContain("#5 ");
  expect(source).not.toContain("#13 ");
  expect(model.calls[0]?.request.maxTokens).toBe(16_000);
});

it.each([
  ["a missing cue", hebrewFor(6, 11), "Missing cues: 12"],
  ["a repeated cue", [...scenes[1], ...hebrewFor(7, 7)], "Repeated cues: 7"],
  ["a cue from another scene", [...scenes[1], ...hebrewFor(13, 13)], "Unknown cues: 13"],
])("asks again after %s", async (_, bad, problem) => {
  const { ctx, model } = testContext({ translate: [reply(bad), reply(scenes[1])] });
  await expect(translateScene(ctx, input, 1, [scenes[0]])).resolves.toEqual(scenes[1]);
  expect(JSON.stringify(model.calls[1]?.request.messages.at(-1))).toContain(problem);
});

it("repeats the start of the previous request, so it can be read from the cache", async () => {
  const { ctx, model } = testContext({ translate: [reply(scenes[1]), reply(scenes[2])] });
  await translateScene(ctx, input, 1, [scenes[0]]);
  await translateScene(ctx, input, 2, [scenes[0], scenes[1]]);
  const [second, third] = model.calls.map((call) => sentTo(call.request));
  if (!second || !third) throw new Error("expected two calls");

  expect(third).toHaveLength(5);
  expect(third.slice(0, 3).map((b) => b.text)).toEqual(second.slice(0, 3).map((b) => b.text));
  expect(third[2]?.text).toContain("#1 שורה 1");
  expect(third[3]?.text).toContain("#6 שורה 6");
  expect(third.map((b) => Boolean(b.endsSharedPrefix))).toEqual([false, false, false, true, false]);
  expect(model.calls[1]?.request.system).toBe(model.calls[0]?.request.system);
});

it("returns exactly the cues that have issues", async () => {
  const fixed = [...hebrewFor(3, 3), ...hebrewFor(9, 9)];
  const { ctx, model } = testContext({ translate: [reply(hebrewFor(3, 4)), reply(fixed)] });
  const issues = [issue(3), issue(9), issue(3)];
  await expect(fixCues(ctx, input, scenes.flat(), issues)).resolves.toEqual(fixed);
  expect(model.calls).toHaveLength(2);
  expect(sentTo(model.calls[0]?.request).at(-1)?.text).toContain("Mira is a woman");
  expect(model.calls[0]?.request.maxTokens).toBe(32_000);
});

it.each([
  ["there are no issues", []],
  ["the issues are about cues that do not exist", [issue(400)]],
])("does not call the model when %s", async (_, issues) => {
  const { ctx, model } = testContext({});
  await expect(fixCues(ctx, input, scenes.flat(), issues)).resolves.toEqual([]);
  expect(model.calls).toHaveLength(0);
});

it("explains a source that is not English, and adds nothing when it is", async () => {
  for (const [lang, extra] of [["eng", ""], ["pob", "The source is Brazilian Portuguese, marked POB"]] as const) {
    const { ctx, model } = testContext({ translate: [reply(scenes[1]), reply(hebrewFor(3, 3))] });
    await translateScene(ctx, { ...input, lang }, 1, [scenes[0]]);
    await fixCues(ctx, { ...input, lang }, scenes.flat(), [issue(3)]);
    for (const { request } of model.calls) {
      expect(sentTo(request).map(({ text }) => text).join()).toContain(`${lang.toUpperCase()} Line `);
      expect(request.system.startsWith(translatePrompt.text)).toBe(true);
      expect(request.system.slice(translatePrompt.text.length)).toEqual(extra ? expect.stringContaining(extra) : "");
    }
  }
});

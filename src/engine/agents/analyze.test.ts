import { expect, it } from "vitest";
import { textReply } from "@/providers/fakes";
import { testContext } from "@tests/fixtures/context";
import { cue } from "@tests/fixtures/cues";
import { alignedCues, analysisOf, glossary } from "@tests/fixtures/episode";
import { analyze, renderCues, type Analysis } from "./analyze";

const good = analysisOf(alignedCues, [8, 20]);
const withCues = (cues: Analysis["cues"]): Analysis => ({ ...good, cues });
const withScenes = (...ranges: [number, number][]): Analysis => ({
  ...good,
  scenes: ranges.map(([first, last]) => ({ first, last, summary: "" })),
});

it("writes each cue with its time and every language", () => {
  const cues = [{ ...cue(12, 41_250, 43_000, "Where were you?", "Tell me."), refs: { ara: ["أين كنتِ؟"] } }];
  expect(renderCues(cues)).toBe("#12 00:41.2 ENG Where were you? | Tell me. / ARA أين كنتِ؟");
});

it("sends the glossary before the cues", async () => {
  const { ctx, model } = testContext({ analyze: [textReply(good)] });
  await expect(analyze(ctx, alignedCues, glossary)).resolves.toEqual(good);
  const content = model.calls[0]?.params.messages[0]?.content;
  expect(content).toMatchObject([
    { text: expect.stringContaining("מירה") },
    { text: expect.stringContaining("<subtitle_data>\n#1 ") },
  ]);
  expect(model.calls[0]?.params.max_tokens).toBe(96_000);
});

it.each<[string, Analysis, string]>([
  ["a missing cue", withCues(good.cues.filter((c) => c.cue !== 7)), "Missing cues: 7"],
  ["a repeated cue", withCues([...good.cues, ...good.cues.slice(3, 4)]), "Repeated cues: 4"],
  ["an unknown cue", withCues([...good.cues, ...analysisOf([cue(99, 0, 1)]).cues]), "Unknown cues: 99"],
  ["a gap between scenes", withScenes([1, 8], [10, 20]), "Scene 2 must start at cue 9"],
  ["overlapping scenes", withScenes([1, 8], [8, 20]), "Scene 2 must start at cue 9"],
  ["a scene that ends before it starts", withScenes([1, 0], [1, 20]), "Scene 1 must end at cue 1 or later"],
  ["scenes that stop early", withScenes([1, 19]), "The last scene must end at cue 20"],
])("asks again after %s", async (_, bad, problem) => {
  const { ctx, model } = testContext({ analyze: [textReply(bad), textReply(good)] });
  await expect(analyze(ctx, alignedCues, glossary)).resolves.toEqual(good);
  expect(JSON.stringify(model.calls[1]?.params.messages.at(-1))).toContain(problem);
});

it("refuses a file longer than an episode before calling the model", async () => {
  const { ctx, model } = testContext({ analyze: [] });
  const many = Array.from({ length: 1201 }, (_, i) => ({ ...cue(i + 1, i * 1000, i * 1000 + 900, "x"), refs: {} }));
  await expect(analyze(ctx, many, glossary)).rejects.toMatchObject({
    reason: "provider_error",
    message: "This file is too long for one episode",
  });
  expect(model.calls).toHaveLength(0);
});

import { expect, it } from "vitest";
import type { z } from "zod";
import { partsOf } from "@/engine/model";
import { textReply } from "@/providers/fake/fakes";
import { testContext } from "@tests/fixtures/context";
import { cue } from "@tests/fixtures/cues";
import { alignedCues, analysisOf, glossary } from "@tests/fixtures/episode";
import { analyzePrompt } from "../prompts/analyze";
import { analysisParts, analyze, type Analysis } from "./analyze";

const good = analysisOf(alignedCues, [8, 20]);
const withCues = (cues: Analysis["cues"]): Analysis => ({ ...good, cues });
const withScenes = (...ranges: [number, number][]): Analysis => ({
  ...good,
  scenes: ranges.map(([first, last]) => ({ first, last, summary: "" })),
});

it("sends the glossary before the cues", async () => {
  const { ctx, model } = testContext({ analyze: [textReply(good)] });
  await expect(analyze(ctx, { cues: alignedCues, lang: "eng", glossary })).resolves.toEqual(good);
  const content = partsOf(model.calls[0]?.request.messages[0]);
  expect(content).toMatchObject([
    { text: expect.stringContaining("מירה") },
    { text: expect.stringContaining("<subtitle_data>\n#1 ") },
  ]);
  expect(model.calls[0]?.request.maxTokens).toBe(96_000);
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
  await expect(analyze(ctx, { cues: alignedCues, lang: "eng", glossary })).resolves.toEqual(good);
  expect(JSON.stringify(model.calls[1]?.request.messages.at(-1))).toContain(problem);
});

it("explains a source that is not English, and adds nothing when it is", async () => {
  const { ctx, model } = testContext({ analyze: [textReply(good), textReply({ ...good, sourceIsOriginal: true })] });
  for (const lang of ["eng", "jpn"]) await analyze(ctx, { cues: alignedCues, lang, glossary });
  const [english, japanese] = model.calls.map(({ request }) => request.system);
  expect(english).toBe(analyzePrompt.text);
  expect(japanese?.startsWith(analyzePrompt.text)).toBe(true);
  expect(japanese).toContain("The source is Japanese, marked JPN");
});

it("asks whether a source that is not English is the original", async () => {
  const { ctx, model } = testContext({ analyze: [textReply({ ...good, sourceIsOriginal: true }), textReply(good)] });
  const korean = await analyze(ctx, { cues: alignedCues, lang: "kor", glossary });
  expect(korean.sourceIsOriginal).toBe(true);
  await analyze(ctx, { cues: alignedCues, lang: "eng", glossary });
  const [asked, english] = model.calls.map(({ request }) => Object.keys((request.answer as z.ZodObject).shape));
  expect(asked).toContain("sourceIsOriginal");
  expect(english).not.toContain("sourceIsOriginal");
});

it("refuses a file longer than an episode before calling the model", async () => {
  const { ctx, model } = testContext({ analyze: [] });
  const many = Array.from({ length: 1201 }, (_, i) => ({ ...cue(i + 1, i * 1000, i * 1000 + 900, "x"), refs: {} }));
  await expect(analyze(ctx, { cues: many, lang: "eng", glossary })).rejects.toMatchObject({
    reason: "file_errors",
    message: "This file is too long for one episode",
  });
  expect(model.calls).toHaveLength(0);
});

it("accepts a longer file for a movie, up to its own limit", async () => {
  const lines = (length: number) => Array.from({ length }, (_, i) => ({ ...cue(i + 1, i * 1000, i * 1000 + 900, "x"), refs: {} }));
  const { ctx, model } = testContext({ analyze: [new Error("asked")] });
  await expect(analyze(ctx, { cues: lines(4001), lang: "eng", glossary, isMovie: true })).rejects.toMatchObject({
    reason: "file_errors",
    message: "This file is too long for one movie",
  });
  expect(model.calls).toHaveLength(0);
  await expect(analyze(ctx, { cues: lines(4000), lang: "eng", glossary, isMovie: true })).rejects.toThrow();
  expect(model.calls.length).toBeGreaterThan(0);
});

const longEpisode = Array.from({ length: 800 }, (_, i) => ({ ...cue(i + 1, i * 1000, i * 1000 + 900, `Line ${i + 1}`), refs: {} }));

/** An answer for one part, with a single scene. */
function answerFor(first: number, last: number, changes: Partial<Analysis> = {}): Analysis {
  const { cues, ...rest } = analysisOf(longEpisode);
  return { ...rest, scenes: [{ first, last, summary: `From ${first}` }], cues: cues.slice(first - 1, last), ...changes };
}
const term = (hebrew: string) => ({ characters: [], terms: [{ source: "tide bell", hebrew }] });

it.each([
  [187, [[1, 187]]],
  [200, [[1, 200]]],
  [201, [[1, 101], [102, 201]]],
  [900, [[1, 180], [181, 360], [361, 540], [541, 720], [721, 900]]],
])("divides %i cues evenly", (count, parts) => {
  expect(analysisParts(count).map(({ first, last }) => [first, last])).toEqual(parts);
});

it("analyzes a long episode in parts that each read all of it", async () => {
  const replies = [
    answerFor(1, 200, { originalLanguage: "fra", additions: term("פעמון הגאות") }),
    answerFor(201, 400, { originalLanguage: "eng", additions: term("פעמון אחר") }),
    answerFor(401, 600),
    answerFor(601, 800),
  ];
  const { ctx, model } = testContext({ analyze: replies.map((reply) => textReply(reply)) });
  const saved: string[] = [];
  const result = await analyze(ctx, { cues: longEpisode, lang: "eng", glossary }, (name, work) => {
    saved.push(name);
    return work();
  });

  expect(saved).toEqual(["analyze-1", "analyze-2", "analyze-3", "analyze-4"]);
  expect(result.originalLanguage).toBe("fra");
  expect(result.scenes.map(({ first, last }) => [first, last])).toEqual([[1, 200], [201, 400], [401, 600], [601, 800]]);
  expect(result.cues.map((entry) => entry.cue)).toEqual(longEpisode.map(({ index }) => index));
  expect(result.additions.terms).toEqual([{ source: "tide bell", hebrew: "פעמון הגאות" }]);

  const contents = model.calls.map(({ request }) => partsOf(request.messages[0]));
  for (const [, subtitles] of contents) {
    expect(subtitles?.text).toContain("Line 1");
    expect(subtitles?.text).toContain("Line 800");
    expect(subtitles?.endsSharedPrefix).toBe(true);
  }
  // What comes before the part's own instructions is identical, so later parts read it from the cache.
  expect(contents[1]?.slice(0, 2)).toEqual(contents[0]?.slice(0, 2));
  expect(contents[1]?.[2]?.text).toContain("cues 201 to 400");
  expect(contents[1]?.[2]?.text).toContain("פעמון הגאות");
});

it("asks again when a part leaves its range", async () => {
  const good = [answerFor(1, 200), answerFor(201, 400), answerFor(401, 600), answerFor(601, 800)].map((reply) => textReply(reply));
  const { ctx, model } = testContext({ analyze: [textReply(answerFor(1, 201)), ...good] });
  await analyze(ctx, { cues: longEpisode, lang: "eng", glossary });
  expect(JSON.stringify(model.calls[1]?.request.messages.at(-1))).toContain("The last scene must end at cue 200");
});

import { expect, it } from "vitest";
import { FakeSource, toolReply, type FakeReply, type FakeSubtitle } from "@/providers/fakes";
import { testContext } from "@tests/fixtures/context";
import { cue, shifted, toSrt, twentyCues } from "@tests/fixtures/cues";
import { locate } from "./locate";

const imdb = "tt1000001";
const target = { imdb, season: 2, episode: 1 };
/** The subtitle library files the same episode under another season. */
const source = { imdb, season: 5, episode: 1 };

const subtitle = (id: string, lang: string, text: FakeSubtitle["text"]): FakeSubtitle => ({
  file: { id, lang, fileName: `Quiet.Harbor.${id}.srt`, url: `https://subs5.strem.io/${id}` },
  ref: source,
  text,
});

const library = new FakeSource({
  series: [
    { source: "imdb", id: imdb, name: "Quiet Harbor", year: "2024", episodes: null },
    { source: "kitsu", id: "501", name: "Quiet Harbor 2", year: "2025", episodes: 12 },
  ],
  episodes: [{ imdb, season: 2, episode: 1, name: "The Lamp", released: "2025-01-05" }],
  subtitles: [
    subtitle("good", "eng", toSrt(twentyCues)),
    subtitle("short", "eng", toSrt(twentyCues.slice(0, 19))),
    subtitle("arabic", "ara", toSrt(shifted(twentyCues, 2000))),
    subtitle("arabic-2", "ara", toSrt(twentyCues.slice(3))),
    subtitle("broken", "jpn", new Error("offline")),
    subtitle("ass", "spa", "[Script Info]"),
  ],
});

const look = [
  { name: "search_series", input: { title: "Quiet Harbor" } },
  { name: "list_episodes", input: { imdb, season: 2 } },
  { name: "list_subtitles", input: source },
];
const inspect = (...ids: string[]) => ids.map((fileId) => ({ name: "inspect_subtitle", input: { fileId } }));
const choice = (changes: Record<string, unknown> = {}) => ({
  name: "submit_choice",
  input: {
    outcome: "found",
    explanation: "The file opens with the episode title.",
    source,
    kitsuId: "501",
    fileId: "good",
    evidence: "confirmed",
    ...changes,
  },
});

function run(...replies: FakeReply[]) {
  const test = testContext({ locate: replies });
  return { ...test, result: locate(test.ctx, library, { title: "Quiet Harbor", target }) };
}
const sentAt = (test: ReturnType<typeof run>, call: number) => JSON.stringify(test.model.calls[call]?.request.messages.at(-1));

it("keeps the Stremio episode apart from the one in the subtitle library", async () => {
  const { result } = run(toolReply(look), toolReply(inspect("good")), toolReply([choice()]));
  await expect(result).resolves.toMatchObject({
    located: { target, source, kitsuId: "501", fileId: "good", evidence: { status: "confirmed" } },
  });
});

it("returns the usable references and skips broken ones", async () => {
  const { base, refs } = await run(toolReply(look), toolReply(inspect("good")), toolReply([choice()])).result;
  expect(base).toEqual(twentyCues);
  expect(Object.keys(refs)).toEqual(["ara"]);
  expect(refs.ara).toHaveLength(20);
});

it("shows a marked sample and how well each reference agrees", async () => {
  const test = run(toolReply(look), toolReply(inspect("good")), toolReply([choice()]));
  await test.result;
  const report = sentAt(test, 2);
  expect(report).toContain("<subtitle_data>");
  expect(report).toContain("20 cues");
  expect(report).toContain("Line 15");
  expect(report).not.toContain("Line 16 ");
  expect(report).not.toContain("Line 15\\\\nLine 16");
  expect(report).toContain("Line 20");
  expect(report).toContain("ara 100%");
});

it.each([
  ["a file it never listed", { fileId: "invented" }, "not in any list"],
  ["a file that is not English", { fileId: "arabic" }, "not English"],
  ["a file that is too short", { fileId: "short" }, "19 cues"],
  ["a source other than the file's", { source: target }, "listed under"],
  ["missing details", { evidence: null }, "needs"],
  ["a Kitsu id that no search returned", { kitsuId: "kitsu:999" }, "Kitsu"],
  ["the IMDb id as a Kitsu id", { kitsuId: imdb }, "Kitsu"],
])("sends back %s and accepts a correction", async (_, changes, problem) => {
  const test = run(
    toolReply(look),
    toolReply(inspect("good", "short", "arabic")),
    toolReply([choice(changes)]),
    toolReply([choice()]),
  );
  await expect(test.result).resolves.toMatchObject({ located: { fileId: "good" } });
  expect(sentAt(test, 3)).toContain(problem);
});

it("asks for a look inside the file before it is chosen", async () => {
  const test = run(toolReply(look), toolReply([choice()]), toolReply(inspect("good")), toolReply([choice()]));
  await test.result;
  expect(sentAt(test, 2)).toContain("Inspect");
});

it.each(["no_match", "no_english"] as const)("stops with the explanation on %s", async (outcome) => {
  const nothing = { source: null, kitsuId: null, fileId: null, evidence: null };
  const { result } = run(toolReply([choice({ ...nothing, outcome, explanation: "The files belong to another episode." })]));
  await expect(result).rejects.toMatchObject({ reason: outcome, message: "The files belong to another episode." });
});

/** Another episode: the same number of cues, at unrelated times. */
const unrelated = twentyCues.map((c, i) => cue(c.index, 5000 + i * i * 977, 6500 + i * i * 977, `Other ${i}`));

function locateWith(...references: FakeSubtitle[]) {
  const files = new FakeSource({
    series: [{ source: "kitsu", id: "501", name: "Quiet Harbor 2", year: "2025", episodes: 12 }],
    episodes: [{ imdb, season: 2, episode: 1, name: "The Lamp", released: null }],
    subtitles: [subtitle("good", "eng", toSrt(twentyCues)), ...references],
  });
  const test = testContext({ locate: [toolReply(look), toolReply(inspect("good")), toolReply([choice()])] });
  return { ...test, result: locate(test.ctx, files, { title: "Quiet Harbor", target }) };
}

it("does not use a reference from another episode, but tells the agent how badly it fits", async () => {
  const test = locateWith(subtitle("wrong", "jpn", toSrt(unrelated)));
  expect((await test.result).refs).toEqual({});
  expect(JSON.stringify(test.model.calls[2]?.request.messages.at(-1))).toMatch(/jpn \d+%/);
});

it("tries the next file when the first one is broken or belongs to another episode", async () => {
  const { refs } = await locateWith(
    subtitle("offline", "jpn", new Error("offline")),
    subtitle("wrong", "jpn", toSrt(unrelated)),
    subtitle("right", "jpn", toSrt(shifted(twentyCues, 700))),
  ).result;
  expect(refs.jpn).toHaveLength(20);
  expect(refs.jpn?.[0]?.lines).toEqual(["Line 1"]);
});

it("tells the agent what the catalog knows about the episode", async () => {
  const test = run(toolReply(look), toolReply(inspect("good")), toolReply([choice()]));
  await test.result;
  const request = JSON.stringify(test.model.calls[0]?.request.messages[0]);
  for (const fact of ["Quiet Harbor", imdb, "The Lamp", "2025-01-05"]) expect(request).toContain(fact);
});

it("does not call the model for an episode the catalog does not have", async () => {
  const { ctx, model } = testContext({ locate: [] });
  const missing = { title: "Quiet Harbor", target: { ...target, episode: 40 } };
  await expect(locate(ctx, library, missing)).rejects.toMatchObject({
    reason: "no_match",
    message: "The catalog does not list Quiet Harbor S02E40.",
  });
  expect(model.calls).toEqual([]);
});

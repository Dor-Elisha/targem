import { expect, it } from "vitest";
import { FakeSource, toolReply, type FakeReply, type FakeSubtitle } from "@/providers/fakes";
import { testContext } from "@tests/fixtures/context";
import { shifted, toSrt, twentyCues } from "@tests/fixtures/cues";
import { hasEpisodeNumber, locate } from "./locate";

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
  series: [{ source: "imdb", id: imdb, name: "Quiet Harbor", year: "2024", episodes: null }],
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
    title: "Quiet Harbor",
    target,
    source,
    kitsuId: "501",
    fileId: "good",
    evidence: "confirmed",
    ...changes,
  },
});

function run(...replies: FakeReply[]) {
  const test = testContext({ locate: replies });
  return { ...test, result: locate(test.ctx, library, "Quiet Harbor S02E01") };
}
const sentAt = (test: ReturnType<typeof run>, call: number) => JSON.stringify(test.model.calls[call]?.params.messages.at(-1));

it.each([
  ["Black Clover S02E13", true],
  ["Black Clover 2x13", true],
  ["season 2 episode 13", true],
  ["פרק 13", true],
  ["Black Clover", false],
  ["  ", false],
])("reads an episode number in %j: %s", (input, expected) => expect(hasEpisodeNumber(input)).toBe(expected));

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
  ["an episode missing from the catalog", { target: { ...target, episode: 40 } }, "not in the catalog"],
  ["a source other than the file's", { source: target }, "listed under"],
  ["missing details", { title: null }, "needs"],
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
  const nothing = { title: null, target: null, source: null, kitsuId: null, fileId: null, evidence: null };
  const { result } = run(toolReply([choice({ ...nothing, outcome, explanation: "Season 9 does not exist." })]));
  await expect(result).rejects.toMatchObject({ reason: outcome, message: "Season 9 does not exist." });
});

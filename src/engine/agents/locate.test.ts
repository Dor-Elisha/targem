import { expect, it } from "vitest";
import { FakeSource, toolReply, type FakeReply, type FakeSubtitle } from "@/providers/fake/fakes";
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
  ["a file that is too short", { fileId: "short" }, "19 cues"],
  ["a source other than the file's", { source: target }, "listed under"],
  ["missing details", { evidence: null }, "needs"],
  ["a Kitsu id that no search returned", { kitsuId: "kitsu:999" }, "Kitsu"],
  ["the IMDb id as a Kitsu id", { kitsuId: imdb }, "Kitsu"],
])("sends back %s and accepts a correction", async (_, changes, problem) => {
  const test = run(
    toolReply(look),
    toolReply(inspect("good", "short")),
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

it.each(["no_match", "no_subtitles"] as const)("stops with the explanation on %s", async (outcome) => {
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

const episodes = [{ imdb, season: 2, episode: 1, name: "The Lamp", released: null }];

/** The files of one episode, whatever their languages, and what the agent does with them. */
function locateAmong(subtitles: FakeSubtitle[], ...replies: FakeReply[]) {
  const files = new FakeSource({
    series: [],
    episodes,
    subtitles,
  });
  const list = toolReply([{ name: "list_subtitles", input: source }]);
  const test = testContext({ locate: [list, ...replies] });
  return { ...test, result: locate(test.ctx, files, { title: "Quiet Harbor", target }) };
}
/** What the tools answered before a call of the model. */
const answerTo = ({ model }: ReturnType<typeof locateAmong>, call: number) =>
  JSON.stringify(model.calls[call]?.request.messages.at(-1));
const choose = (fileId: string) => toolReply([choice({ fileId, kitsuId: null })]);
const spanish = subtitle("spanish", "spa", toSrt(twentyCues));

it.each(["spa", "kor"])("uses %s when there is no English", async (lang) => {
  const only = subtitle("only", lang, toSrt(twentyCues));
  const { located, base } = await locateAmong([only], toolReply(inspect("only")), choose("only")).result;
  expect(located.lang).toBe(lang);
  expect(base).toEqual(twentyCues);
});

it("uses another language when the English file is not usable", async () => {
  const short = subtitle("short", "eng", toSrt(twentyCues.slice(0, 19)));
  const { result } = locateAmong([short, spanish], toolReply(inspect("short", "spanish")), choose("spanish"));
  await expect(result).resolves.toMatchObject({ located: { lang: "spa" } });
});

it("downloads an English file again after a failure, and gives up on it after the second one", async () => {
  const broken = subtitle("broken", "eng", new Error("offline"));
  const test = locateAmong(
    [broken, spanish],
    toolReply(inspect("broken", "spanish")),
    choose("spanish"),
    toolReply(inspect("broken")),
    choose("spanish"),
  );
  await expect(test.result).resolves.toMatchObject({ located: { lang: "spa" } });
  expect(answerTo(test, 3)).toContain("Inspect an English file");
});

it("stays with English when only its first download failed", async () => {
  let failures = 1;
  const flaky = new FakeSource({ series: [], episodes, subtitles: [subtitle("good", "eng", toSrt(twentyCues)), spanish] });
  const download = flaky.download.bind(flaky);
  flaky.download = async (file) => {
    if (file.id === "good" && failures-- > 0) throw new Error("offline");
    return download(file);
  };
  const list = toolReply([{ name: "list_subtitles", input: source }]);
  const { ctx } = testContext({ locate: [list, toolReply(inspect("good")), toolReply(inspect("good")), choose("good")] });
  await expect(locate(ctx, flaky, { title: "Quiet Harbor", target })).resolves.toMatchObject({ located: { lang: "eng" } });
});

it("does not count a look at English that was asked for together with the choice", async () => {
  const good = subtitle("good", "eng", toSrt(twentyCues));
  const together = toolReply([...inspect("good"), choice({ fileId: "spanish", kitsuId: null })]);
  const test = locateAmong([good, spanish], toolReply(inspect("spanish")), together, choose("good"));
  await expect(test.result).resolves.toMatchObject({ located: { lang: "eng" } });
});

it("looks at English that is listed at another position first", async () => {
  const elsewhere = { ...subtitle("elsewhere", "eng", toSrt(twentyCues)), ref: { imdb, season: 9, episode: 1 } };
  const test = locateAmong(
    [spanish, elsewhere],
    toolReply([{ name: "list_subtitles", input: elsewhere.ref }, ...inspect("spanish")]),
    choose("spanish"),
    toolReply(inspect("elsewhere")),
    choose("spanish"),
  );
  await expect(test.result).resolves.toMatchObject({ located: { lang: "spa" } });
  expect(answerTo(test, 3)).toContain("season 9 episode 1");
});

it("tells a library that does not answer from an episode without subtitles", async () => {
  const none = toolReply([choice({ outcome: "no_subtitles", source: null, kitsuId: null, fileId: null, evidence: null })]);
  const offline = { reason: "provider_error", message: "The subtitle library is not responding. Try again later." };
  const files = new FakeSource({ series: [], episodes, subtitles: [] });
  files.listSubtitles = () => Promise.reject(new Error("503"));
  const { ctx } = testContext({ locate: [toolReply([{ name: "list_subtitles", input: source }]), none] });
  await expect(locate(ctx, files, { title: "Quiet Harbor", target })).rejects.toMatchObject(offline);

  const broken = subtitle("broken", "spa", new Error("503"));
  const { result } = locateAmong([broken], toolReply(inspect("broken")), toolReply(inspect("broken")), none);
  await expect(result).rejects.toMatchObject(offline);
});

it("does not say that there are no subtitles before looking at other languages", async () => {
  const none = { outcome: "no_subtitles", source: null, kitsuId: null, fileId: null, evidence: null };
  const test = locateAmong([spanish], toolReply([choice(none)]), toolReply(inspect("spanish")), choose("spanish"));
  await expect(test.result).resolves.toMatchObject({ located: { lang: "spa" } });
  expect(answerTo(test, 2)).toContain("Inspect");
});

it("does not give up on English without looking at it", async () => {
  const good = subtitle("good", "eng", toSrt(twentyCues));
  const test = locateAmong(
    [good, spanish],
    toolReply(inspect("spanish")),
    choose("spanish"),
    toolReply(inspect("good")),
    choose("good"),
  );
  await expect(test.result).resolves.toMatchObject({ located: { lang: "eng" } });
  expect(answerTo(test, 3)).toContain("Inspect an English file");
});

it("never translates from Hebrew", async () => {
  const hebrew = subtitle("hebrew", "heb", toSrt(twentyCues));
  const test = locateAmong([hebrew, spanish], toolReply(inspect("hebrew", "spanish")), choose("hebrew"), choose("spanish"));
  await expect(test.result).resolves.toMatchObject({ located: { lang: "spa" } });
  expect(answerTo(test, 3)).toContain("already Hebrew");
});

it("keeps partial English as a reference for the language it translates from", async () => {
  const longer = [...twentyCues, ...twentyCues.map((c, i) => cue(21 + i, c.startMs + 90_000, c.endMs + 90_000, `More ${i}`))];
  const english = subtitle("partial", "eng", toSrt(twentyCues));
  const full = subtitle("full", "spa", toSrt(longer));
  const { refs } = await locateAmong([english, full], toolReply(inspect("partial", "full")), choose("full")).result;
  expect(Object.keys(refs)).toEqual(["eng"]);
});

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

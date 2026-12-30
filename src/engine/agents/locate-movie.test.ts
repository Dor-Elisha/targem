import { expect, it } from "vitest";
import { FakeSource, toolReply, type FakeMovie, type FakeReply, type FakeSubtitle } from "@/providers/fake/fakes";
import { testContext } from "@tests/fixtures/context";
import { shifted, toSrt, twentyCues } from "@tests/fixtures/cues";
import { locateMovie } from "./locate-movie";

const target = { imdb: "tt1000009", kind: "movie" as const, year: 2016 };
const subtitle = (id: string, lang: string, text: FakeSubtitle["text"] = toSrt(twentyCues)): FakeSubtitle => ({
  file: { id, lang, fileName: `Harbor.Lantern.${id}.srt`, url: `https://subs5.strem.io/${id}` },
  ref: target,
  text,
});
const known: FakeMovie = { imdb: target.imdb, name: "Harbor Lantern", year: "2016", poster: null, description: "A lamp goes out." };

function run(subtitles: FakeSubtitle[], replies: FakeReply[], movies = [known]) {
  const test = testContext({ locate: replies });
  const source = new FakeSource({ series: [], episodes: [], subtitles, movies });
  return { ...test, result: locateMovie(test.ctx, source, { title: "Harbor Lantern", target }) };
}
const inspect = (...ids: string[]) => toolReply(ids.map((fileId) => ({ name: "inspect_subtitle", input: { fileId } })));
const submit = (changes: Record<string, unknown> = {}) =>
  toolReply([
    { name: "submit_choice", input: { outcome: "found", explanation: "The name matches.", fileId: "good", evidence: "confirmed", ...changes } },
  ]);

it("finds the file of a movie and its references, without a position", async () => {
  const { result, model } = run([subtitle("good", "eng"), subtitle("arabic", "ara", toSrt(shifted(twentyCues, 2000)))], [inspect("good"), submit()]);
  const { located, base, refs } = await result;
  expect(located).toEqual({
    title: "Harbor Lantern",
    target,
    source: target,
    kitsuId: null,
    fileId: "good",
    fileName: "Harbor.Lantern.good.srt",
    lang: "eng",
    evidence: { status: "confirmed", detail: "The name matches." },
  });
  expect(base).toEqual(twentyCues);
  expect(Object.keys(refs)).toEqual(["ara"]);
  const request = model.calls[0]?.request;
  expect(request?.tools?.map(({ name }) => name)).toEqual(["inspect_subtitle", "submit_choice"]);
  expect(JSON.stringify(request?.messages)).toContain("A lamp goes out.");
  expect(`${request?.system}`).not.toMatch(/season/i);
});

it.each([
  ["nothing", [], "This movie has no subtitles to translate from yet."],
  ["only Hebrew", [subtitle("hebrew", "heb")], "This movie has subtitles in Hebrew only, so there is nothing to translate from."],
])("stops before the model is asked when there is %s", async (_, subtitles, message) => {
  const { result, model } = run(subtitles, []);
  await expect(result).rejects.toMatchObject({ reason: "no_subtitles", message });
  expect(model.calls).toHaveLength(0);
});

it("says that the library is down, not that there is nothing", async () => {
  const { result } = run([], [], [{ ...known, isUnreachable: true }]);
  await expect(result).rejects.toMatchObject({ reason: "provider_error" });
});

it("works for a movie that the catalog cannot describe", async () => {
  await expect(run([subtitle("good", "eng")], [inspect("good"), submit()], []).result).resolves.toMatchObject({ located: { fileId: "good" } });
});

it("shows the best files of each language, and never Hebrew", async () => {
  const many = Array.from({ length: 30 }, (_, i) => subtitle(`e${i}`, "eng"));
  const { result, model } = run([subtitle("good", "eng"), ...many, subtitle("hebrew", "heb")], [inspect("good"), submit()]);
  await result;
  const request = JSON.stringify(model.calls[0]?.request.messages);
  expect(request).toContain("Harbor.Lantern.e5.srt");
  expect(request).not.toContain("Harbor.Lantern.e25.srt");
  expect(request).not.toContain("Harbor.Lantern.hebrew.srt");
});

it.each([
  ["a file it was not shown", submit({ fileId: "invented" }), "not in any list"],
  ["missing details", submit({ evidence: null }), "needs a fileId and evidence"],
  ["another language while English was not inspected", submit({ fileId: "arabic" }), "Inspect an English file before giving up on English"],
])("sends back %s", async (_, wrong, problem) => {
  const { result, model } = run([subtitle("good", "eng"), subtitle("arabic", "ara")], [inspect("arabic"), wrong, inspect("good"), submit()]);
  await expect(result).resolves.toMatchObject({ located: { fileId: "good" } });
  expect(JSON.stringify(model.calls[2]?.request.messages.at(-1))).toContain(problem);
});

it("stops with the explanation when the files belong to another movie", async () => {
  const { result } = run(
    [subtitle("good", "eng")],
    [inspect("good"), submit({ outcome: "no_match", explanation: "They belong to another movie.", fileId: null, evidence: null })],
  );
  await expect(result).rejects.toMatchObject({ reason: "no_match", message: "They belong to another movie." });
});

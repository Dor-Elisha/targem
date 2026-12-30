import { describe, expect, it, vi } from "vitest";
import type { LibraryEntry, SubtitleFile } from "@/engine/ports";
import { checkMovie, isBlocked, MOVIE_NOTES, suggestTitles, yearOf } from "./movies";
import type { SeriesSuggestion } from "./series";

const title = (imdb: string, name: string, year = "2016"): SeriesSuggestion => ({ imdb, name, year, poster: null });
const giving = (...found: SeriesSuggestion[]) => async () => found;
const down = async () => Promise.reject(new Error("offline"));

describe("a search in both catalogs", () => {
  const search = (query: string, series: () => Promise<SeriesSuggestion[]>, movies: () => Promise<SeriesSuggestion[]>) =>
    suggestTitles(query, { suggestSeries: series }, { suggestMovies: movies });

  it("mixes series and movies, and says which is which", async () => {
    const found = await search("quiet", giving(title("tt1", "Quiet A"), title("tt2", "Quiet B")), giving(title("tt3", "Quiet C")));
    expect(found.map(({ name, kind }) => [name, kind])).toEqual([
      ["Quiet A", "series"],
      ["Quiet C", "movie"],
      ["Quiet B", "series"],
    ]);
  });

  it("puts an exact name first", async () => {
    const found = await search("your name", giving(title("tt1", "Say Your Name")), giving(title("tt2", "Call Your Name"), title("tt3", "Your Name.")));
    expect(found[0]).toMatchObject({ name: "Your Name.", kind: "movie" });
  });

  it("keeps two results that share an id apart", async () => {
    const found = await search("quiet", giving(title("tt1", "Quiet")), giving(title("tt1", "Quiet")));
    expect(found.map(({ kind }) => kind)).toEqual(["series", "movie"]);
  });

  it("answers when one catalog is down, and fails when both are", async () => {
    await expect(search("quiet", down, giving(title("tt3", "Quiet")))).resolves.toHaveLength(1);
    await expect(search("quiet", giving(title("tt1", "Quiet")), down)).resolves.toHaveLength(1);
    await expect(search("quiet", down, down)).rejects.toThrow("offline");
  });

  it("does not claim that nothing exists when one catalog is down and the other found nothing", async () => {
    await expect(search("quiet", down, giving())).rejects.toThrow("offline");
    await expect(search("quiet", giving(), down)).rejects.toThrow("offline");
  });

  it("is the search for series alone where there are no movies", async () => {
    const found = [title("tt1", "Quiet")];
    await expect(suggestTitles("quiet", { suggestSeries: giving(...found) }, null)).resolves.toEqual(found);
  });
});

it.each([
  ["2016", 2016],
  ["2016-2018", 2016],
  ["", null],
  [null, null],
])("reads the year from %j", (text, year) => {
  expect(yearOf(text)).toBe(year);
});

describe("the check before a movie is translated", () => {
  const ref = { imdb: "tt1000001", kind: "movie" as const, year: 2016 };
  const file = (lang: string): SubtitleFile => ({ id: lang, lang, fileName: "", url: "" });
  const check = (files: SubtitleFile[] | Error, finished: LibraryEntry[] | Error = []) =>
    checkMovie(ref, {
      movies: { listSubtitles: async () => (files instanceof Error ? Promise.reject(files) : files) },
      listFinished: async () => (finished instanceof Error ? Promise.reject(finished) : finished),
    });

  it.each([
    ["ready", [file("eng")]],
    ["ready", [file("jpn")]],
    ["hebrew", [file("eng"), file("heb")]],
    ["only_hebrew", [file("heb")]],
    ["no_subtitles", []],
  ])("finds %s", async (status, files) => {
    await expect(check(files)).resolves.toBe(status);
  });

  it("offers a finished movie, even when the library is down", async () => {
    await expect(check(new Error("offline"), [{ ...ref, year: null, title: "Harbor Lantern" }])).resolves.toBe("finished");
  });

  it("does not take an episode under the same id for the movie", async () => {
    await expect(check([file("eng")], [{ imdb: ref.imdb, season: 1, episode: 1, title: "x" }])).resolves.toBe("ready");
  });

  it("says when it could not look", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(check(new Error("offline"))).resolves.toBe("unknown");
    await expect(check([file("eng")], new Error("unreadable"))).resolves.toBe("ready");
    vi.restoreAllMocks();
  });

  it("stops only where there is nothing to translate from, and always explains", () => {
    expect((["ready", "hebrew", "unknown", "finished"] as const).filter(isBlocked)).toEqual([]);
    expect((["only_hebrew", "no_subtitles"] as const).filter(isBlocked)).toHaveLength(2);
    expect(MOVIE_NOTES.hebrew.join(" ")).toBe("Hebrew subtitles already exist for this movie. You can still translate it with Targem.");
    expect(MOVIE_NOTES.ready).toEqual([]);
  });
});

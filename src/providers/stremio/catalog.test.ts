import { expect, it } from "vitest";
import { jsonResponse, stubFetch } from "@tests/fixtures/fetch";
import { StremioSource } from "./catalog";

const cinemeta = { metas: [{ id: "tt1000001", name: "Quiet Harbor", releaseInfo: "2024-", poster: "x" }] };
const kitsu = {
  data: [{ id: "501", attributes: { canonicalTitle: "Quiet Harbor 2", startDate: "2025-01-05", episodeCount: 12 } }],
};

it("merges both catalogs", async () => {
  const { fetchFn } = stubFetch({
    "https://v3-cinemeta.strem.io/catalog/": jsonResponse(cinemeta),
    "https://kitsu.io/api/edge/anime": jsonResponse(kitsu),
  });
  await expect(new StremioSource(fetchFn).searchSeries("Quiet Harbor")).resolves.toEqual([
    { source: "imdb", id: "tt1000001", name: "Quiet Harbor", year: "2024-", episodes: null },
    { source: "kitsu", id: "501", name: "Quiet Harbor 2", year: "2025", episodes: 12 },
  ]);
});

it("still answers when one catalog is down, but not when both are", async () => {
  const one = stubFetch({ "https://v3-cinemeta.strem.io/catalog/": jsonResponse(cinemeta) });
  await expect(new StremioSource(one.fetchFn).searchSeries("Quiet Harbor")).resolves.toHaveLength(1);
  await expect(new StremioSource(stubFetch({}).fetchFn).searchSeries("Quiet Harbor")).rejects.toThrow();
});

it("escapes the title in the address", async () => {
  const { fetchFn, requests } = stubFetch({ "https://v3-cinemeta.strem.io/catalog/": jsonResponse(cinemeta) });
  await new StremioSource(fetchFn).searchSeries("A/B?c=1");
  expect(requests.map((r) => r.url)).toContain(
    "https://v3-cinemeta.strem.io/catalog/series/top/search=A%2FB%3Fc%3D1.json",
  );
});

it("lists one season in order", async () => {
  const videos = [
    { season: 2, episode: 2, name: "Second", released: "2025-01-12T00:00:00.000Z" },
    { season: 1, number: 1, name: "Other season" },
    { season: 2, number: 1, title: "First" },
  ];
  const { fetchFn } = stubFetch({ "https://v3-cinemeta.strem.io/meta/": jsonResponse({ meta: { videos } }) });
  await expect(new StremioSource(fetchFn).listEpisodes("tt1000001", 2)).resolves.toEqual([
    { season: 2, episode: 1, name: "First", released: null },
    { season: 2, episode: 2, name: "Second", released: "2025-01-12" },
  ]);
});

it("lists subtitles with Blu-ray files first", async () => {
  const file = (id: string, subtitleFileName: string | undefined) => ({
    id,
    lang: "eng",
    url: `https://subs5.strem.io/${id}`,
    subtitleFileName,
    m: "i",
  });
  const subtitles = [file("1", "Show.WEB.srt"), file("2", undefined), file("3", "Show.BluRay.srt")];
  const { fetchFn, requests } = stubFetch({ "https://opensubtitles-v3.strem.io/": jsonResponse({ subtitles }) });
  const found = await new StremioSource(fetchFn).listSubtitles({ imdb: "tt1000001", season: 5, episode: 13 });
  expect(found.map((f) => [f.id, f.fileName])).toEqual([["3", "Show.BluRay.srt"], ["1", "Show.WEB.srt"], ["2", ""]]);
  expect(requests[0]?.url).toBe("https://opensubtitles-v3.strem.io/subtitles/series/tt1000001:5:13.json");
});

it("rejects an answer of the wrong shape", async () => {
  const { fetchFn } = stubFetch({ "https://opensubtitles-v3.strem.io/": new Response("<html>") });
  const listing = new StremioSource(fetchFn).listSubtitles({ imdb: "tt1000001", season: 1, episode: 1 });
  await expect(listing).rejects.toThrow("unexpected answer");
});

it("suggests series of any kind, with posters from the catalog only", async () => {
  const poster = "https://images.metahub.space/poster/small/tt1000001/img";
  const metas = [
    { id: "tt1000001", name: "Quiet Harbor", releaseInfo: "2024-", poster },
    { id: "tt1000002", name: "Quiet Hours", poster: "https://evil.example/x.png" },
    { id: "custom:1", name: "Not from IMDb" },
  ];
  const { fetchFn } = stubFetch({ "https://v3-cinemeta.strem.io/catalog/": jsonResponse({ metas }) });
  await expect(new StremioSource(fetchFn).suggestSeries("quiet")).resolves.toEqual([
    { imdb: "tt1000001", name: "Quiet Harbor", year: "2024-", poster },
    { imdb: "tt1000002", name: "Quiet Hours", year: null, poster: null },
  ]);
});

it("lists every episode of a series", async () => {
  const videos = [
    { season: 1, episode: 1, name: "First" },
    { season: 2, episode: 1, name: "Second" },
  ];
  const { fetchFn } = stubFetch({ "https://v3-cinemeta.strem.io/meta/": jsonResponse({ meta: { videos } }) });
  await expect(new StremioSource(fetchFn).listAllEpisodes("tt1000001")).resolves.toHaveLength(2);
});

const movie = { imdb: "tt1000009", kind: "movie" as const, year: 2016 };

it("suggests movies from their own catalog", async () => {
  const metas = [{ id: "tt1000009", name: "Harbor Lantern", releaseInfo: "2016" }];
  const { fetchFn, requests } = stubFetch({ "https://v3-cinemeta.strem.io/catalog/movie/": jsonResponse({ metas }) });
  await expect(new StremioSource(fetchFn).suggestMovies("harbor lantern")).resolves.toEqual([
    { imdb: "tt1000009", name: "Harbor Lantern", year: "2016", poster: null },
  ]);
  expect(requests[0]?.url).toBe("https://v3-cinemeta.strem.io/catalog/movie/top/search=harbor%20lantern.json");
});

it("lists the subtitles of a movie", async () => {
  const { fetchFn, requests } = stubFetch({ "https://opensubtitles-v3.strem.io/": jsonResponse({ subtitles: [] }) });
  await expect(new StremioSource(fetchFn).listSubtitles(movie)).resolves.toEqual([]);
  expect(requests[0]?.url).toBe("https://opensubtitles-v3.strem.io/subtitles/movie/tt1000009.json");
});

it("tells what a movie is about", async () => {
  const meta = { name: "Harbor Lantern", year: "2016", releaseInfo: "2017", description: "A lamp goes out." };
  const { fetchFn } = stubFetch({ "https://v3-cinemeta.strem.io/meta/movie/tt1000009.json": jsonResponse({ meta }) });
  await expect(new StremioSource(fetchFn).movieInfo("tt1000009")).resolves.toEqual({
    name: "Harbor Lantern",
    year: "2016",
    description: "A lamp goes out.",
  });
});

it("does not know a movie without a name", async () => {
  const { fetchFn } = stubFetch({ "https://v3-cinemeta.strem.io/meta/movie/": jsonResponse({ meta: {} }) });
  await expect(new StremioSource(fetchFn).movieInfo("tt1000009")).resolves.toBeNull();
});

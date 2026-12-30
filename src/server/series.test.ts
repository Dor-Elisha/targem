import { expect, it, vi } from "vitest";
import type { SeriesCatalog } from "@/lib/series";
import { seasonsResponse, suggestionsResponse } from "./series";
import type { Settings } from "./settings";

const local: Settings = { mode: "live", access: null };

const suggestion = { imdb: "tt1000001", name: "Quiet Harbor", year: "2024", poster: null };
const catalog: SeriesCatalog = {
  suggestSeries: async () => [suggestion],
  listAllEpisodes: async () => [{ season: 1, episode: 1, name: "The Lamp", released: "2025-01-01" }],
};
const nothing = async () => [];
const offline = async () => {
  throw new Error("secret address");
};
const get = (path: string, host = "127.0.0.1:3200") => new Request(`http://${host}${path}`, { headers: { host } });

it("suggests series", async () => {
  const response = await suggestionsResponse(get("/api/series?q=quiet"), local, catalog);
  await expect(response.json()).resolves.toEqual([suggestion]);
});

it.each(["", "%20a%20", "a".repeat(101)])("does not search for %j", async (query) => {
  const suggestSeries = vi.fn(catalog.suggestSeries);
  const response = await suggestionsResponse(get(`/api/series?q=${query}`), local, { ...catalog, suggestSeries });
  await expect(response.json()).resolves.toEqual([]);
  expect(suggestSeries).not.toHaveBeenCalled();
});

it("lists seasons with what is already translated", async () => {
  const uploaded = async () => [{ imdb: "tt1000001", season: 1, episode: 1, title: "" }];
  const response = await seasonsResponse(get("/"), local, "tt1000001", { catalog, listFinished: uploaded });
  await expect(response.json()).resolves.toEqual({
    seasons: [{ season: 1, episodes: [{ episode: 1, name: "The Lamp", blockedBy: "finished" }] }],
    isLibraryChecked: true,
  });
});

it("still lists seasons when the library cannot be read", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const response = await seasonsResponse(get("/"), local, "tt1000001", { catalog, listFinished: offline });
  await expect(response.json()).resolves.toMatchObject({ seasons: [{ season: 1 }], isLibraryChecked: false });
  log.mockRestore();
});

it("explains a catalog that does not answer, without details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const broken = { suggestSeries: offline, listAllEpisodes: offline };
  for (const response of [
    await suggestionsResponse(get("/api/series?q=quiet"), local, broken),
    await seasonsResponse(get("/"), local, "tt1000001", { catalog: broken, listFinished: nothing }),
  ]) {
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ error: "The series catalog is not responding" });
  }
  log.mockRestore();
});

it("refuses other hosts and ids that are not from IMDb", async () => {
  expect((await suggestionsResponse(get("/api/series?q=quiet", "evil.example"), local, catalog)).status).toBe(403);
  expect((await seasonsResponse(get("/", "evil.example"), local, "tt1000001", { catalog, listFinished: nothing })).status).toBe(403);
  expect((await seasonsResponse(get("/"), local, "../x", { catalog, listFinished: nothing })).status).toBe(404);
});

it("offers only the recorded episode in the demo", async () => {
  const demo = { title: "", target: { imdb: "tt1000009", season: 1, episode: 1 }, series: suggestion };
  const response = await seasonsResponse(get("/"), { mode: "demo", access: null }, "tt1000001", { catalog, listFinished: nothing, demo });
  await expect(response.json()).resolves.toMatchObject({ seasons: [{ episodes: [{ blockedBy: "demo" }] }] });
});

it("adds movies to the search only where they can be translated", async () => {
  const movie = { imdb: "tt1000009", name: "Quiet Lantern", year: "2016", poster: null };
  const movies = { suggestMovies: async () => [movie], listSubtitles: nothing };
  const withMovies = await suggestionsResponse(get("/api/series?q=quiet"), local, catalog, movies);
  await expect(withMovies.json()).resolves.toEqual([{ ...suggestion, kind: "series" }, { ...movie, kind: "movie" }]);
  const without = await suggestionsResponse(get("/api/series?q=quiet"), local, catalog, null);
  await expect(without.json()).resolves.toEqual([suggestion]);
});

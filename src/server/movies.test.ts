import { expect, it, vi } from "vitest";
import { movieResponse } from "./movies";
import type { Settings } from "./settings";

const local: Settings = { mode: "live", access: null };
const get = (host = "127.0.0.1:3200") => new Request(`http://${host}/api/movies/tt1000009`, { headers: { host } });
const files = [{ id: "1", lang: "eng", fileName: "", url: "" }];
const services = {
  movies: { suggestMovies: async () => [], listSubtitles: async () => files },
  listFinished: async () => [{ imdb: "tt1000008", kind: "movie" as const, year: 2016, title: "Harbor Lantern" }],
};

it("says what can be done with a movie", async () => {
  await expect((await movieResponse(get(), local, "tt1000009", services)).json()).resolves.toEqual({ status: "ready" });
  await expect((await movieResponse(get(), local, "tt1000008", services)).json()).resolves.toEqual({ status: "finished" });
});

it("knows no movies where they cannot be translated, and refuses other hosts and ids", async () => {
  const listSubtitles = vi.fn(services.movies.listSubtitles);
  expect((await movieResponse(get(), local, "tt1000009", { ...services, movies: null })).status).toBe(404);
  expect((await movieResponse(get(), local, "../x", { ...services, movies: { ...services.movies, listSubtitles } })).status).toBe(404);
  expect((await movieResponse(get("evil.example"), local, "tt1000009", { ...services, movies: { ...services.movies, listSubtitles } })).status).toBe(403);
  expect(listSubtitles).not.toHaveBeenCalled();
});

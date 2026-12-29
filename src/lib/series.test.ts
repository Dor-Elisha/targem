import { expect, it } from "vitest";
import { groupSeasons } from "./series";

const imdb = "tt1000001";
const now = new Date("2026-06-01T12:00:00Z");
const episode = (season: number, number: number, released: string | null = "2025-01-01") => ({
  season,
  episode: number,
  name: `Name ${number}`,
  released,
});

it("groups episodes by season, in order", () => {
  const seasons = groupSeasons([episode(2, 1), episode(1, 2), episode(1, 1)], { imdb, finished: [], now });
  expect(seasons.map((s) => [s.season, s.episodes.map((e) => e.episode)])).toEqual([[1, [1, 2]], [2, [1]]]);
});

it("leaves out specials and episodes that have not aired", () => {
  const all = [episode(0, 1), episode(1, 0), episode(1, 1, "2026-06-01"), episode(1, 2, "2026-06-02"), episode(1, 3, null)];
  const seasons = groupSeasons(all, { imdb, finished: [], now });
  expect(seasons).toEqual([{ season: 1, episodes: [{ episode: 1, name: "Name 1", blockedBy: null }] }]);
});

it("marks what is already translated, for this series only", () => {
  const finished = [
    { imdb, season: 1, episode: 2 },
    { imdb: "tt2000002", season: 1, episode: 1 },
  ];
  const [season] = groupSeasons([episode(1, 1), episode(1, 2)], { imdb, finished, now });
  expect(season?.episodes.map((e) => e.blockedBy)).toEqual([null, "finished"]);
});

it("blocks every episode outside the demo", () => {
  const all = [1, 2].map((episode) => ({ season: 1, episode, name: "", released: "2024-01-01" }));
  const only = { imdb: "tt1000001", season: 1, episode: 2 };
  const blocks = (imdb: string) =>
    groupSeasons(all, { imdb, finished: [], now: new Date("2025-01-01"), only })[0]?.episodes.map((e) => e.blockedBy);
  expect(blocks("tt1000001")).toEqual(["demo", null]);
  expect(blocks("tt1000002")).toEqual(["demo", "demo"]);
});

import { expect, it } from "vitest";
import { subtitleFileName, subtitlePath } from "./subtitles";

const movie = { imdb: "tt1000001", kind: "movie" as const, year: 2016 };
const episode = { imdb: "tt1000001", season: 2, episode: 1 };

it.each([
  ["Your Name.", 2016, "Your Name 2016.he.srt"],
  ["1917", 2019, "1917 2019.he.srt"],
  ["Amélie", 2001, "Amelie 2001.he.srt"],
  ["The Keeper's Lamp: Part 2", 1999, "The Keepers Lamp Part 2 1999.he.srt"],
  ["君の名は", 2016, "Movie 2016.he.srt"],
  ["Harbor Lantern", null, "Harbor Lantern.he.srt"],
])("names the file of the movie %j from %j", (title, year, name) => {
  expect(subtitleFileName({ ...movie, year, title })).toBe(name);
});

it("keeps the names and addresses of episodes", () => {
  expect(subtitleFileName({ ...episode, title: "Quiet Harbor" })).toBe("Quiet.Harbor.S02E01.he.srt");
  expect(subtitlePath(episode)).toBe("/api/subtitles/tt1000001/2/1");
  expect(subtitlePath(movie)).toBe("/api/subtitles/tt1000001");
});

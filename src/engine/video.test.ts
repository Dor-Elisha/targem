import { describe, expect, it } from "vitest";
import { videoRefSchema } from "./types";
import { isMovie, isSameVideo, videoInWords, videoName } from "./video";

const episode = { imdb: "tt1000001", season: 1, episode: 2 };
const movie = { imdb: "tt1000001", kind: "movie" as const, year: 2016 };

describe("the name of what is translated", () => {
  it("is as it always was for an episode", () => {
    expect(videoName({ title: "Quiet Harbor", target: episode })).toBe("Quiet Harbor S01E02");
    expect(videoInWords({ title: "Quiet Harbor", target: episode })).toBe("Quiet Harbor, season 1, episode 2");
  });

  it("has the year for a movie, when it is known", () => {
    expect(videoName({ title: "Harbor Lantern", target: movie })).toBe("Harbor Lantern (2016)");
    expect(videoInWords({ title: "Harbor Lantern", target: movie })).toBe("Harbor Lantern (2016)");
    expect(videoName({ title: "Harbor Lantern", target: { ...movie, year: null } })).toBe("Harbor Lantern");
  });
});

it("tells a movie from an episode, also under the same id", () => {
  expect(isMovie(movie)).toBe(true);
  expect(isMovie(episode)).toBe(false);
  expect(isSameVideo(movie, episode)).toBe(false);
  expect(isSameVideo(episode, movie)).toBe(false);
  expect(isSameVideo(episode, { ...episode })).toBe(true);
  expect(isSameVideo(episode, { ...episode, episode: 3 })).toBe(false);
});

it("knows a movie by its id, since catalogs disagree about years", () => {
  expect(isSameVideo(movie, { ...movie, year: 2017 })).toBe(true);
  expect(isSameVideo(movie, { ...movie, imdb: "tt1000002" })).toBe(false);
});

it("reads both kinds from storage without mixing them", () => {
  expect(videoRefSchema.parse(episode)).toEqual(episode);
  expect(videoRefSchema.parse(movie)).toEqual(movie);
  expect(videoRefSchema.safeParse({ imdb: "tt1000001" }).success).toBe(false);
});

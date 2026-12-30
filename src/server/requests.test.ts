import { expect, it } from "vitest";
import { episodeParams, inviteRequest, startRequest } from "./requests";

const target = { imdb: "tt1000001", season: 1, episode: 2 };
const isValid = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;

it("reads the chosen episode", () => {
  expect(startRequest.parse({ title: "  Quiet Harbor ", target })).toEqual({ title: "Quiet Harbor", target });
});

it.each([
  null,
  {},
  { title: " ", target },
  { title: "Quiet Harbor" },
  { title: "Quiet Harbor", target: { ...target, imdb: "../x" } },
  { title: "Quiet Harbor", target: { ...target, episode: 0 } },
  { title: "Quiet Harbor", target: { ...target, season: "1" } },
])("rejects %j", (body) => expect(isValid(startRequest, body)).toBe(false));

it("reads an episode from an address", () => {
  expect(episodeParams.parse({ imdb: "tt1000001", season: "1", episode: "2" })).toEqual(target);
  for (const season of ["0", "-1", "1.5", "x", ""]) expect(isValid(episodeParams, { ...target, season })).toBe(false);
});

it("limits what an invite can give", () => {
  expect(inviteRequest.parse({ name: " Noa ", episodes: 3 })).toEqual({ name: "Noa", episodes: 3 });
  for (const episodes of [0, 21, 1.5, "3"]) expect(isValid(inviteRequest, { name: "Noa", episodes })).toBe(false);
  expect(isValid(inviteRequest, { name: " ", episodes: 3 })).toBe(false);
});

it("reads a chosen movie", () => {
  const movie = { imdb: "tt1000009", kind: "movie", year: 2016 };
  expect(startRequest.parse({ title: "Harbor Lantern", target: movie })).toEqual({ title: "Harbor Lantern", target: movie });
  expect(isValid(startRequest, { title: "Harbor Lantern", target: { ...movie, year: null } })).toBe(true);
  for (const changes of [{ imdb: "../x" }, { kind: "series" }, { year: "2016" }, { year: 20160 }]) {
    expect(isValid(startRequest, { title: "Harbor Lantern", target: { ...movie, ...changes } })).toBe(false);
  }
});

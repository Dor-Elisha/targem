import { expect, it } from "vitest";
import { parseStart } from "./requests";

const target = { imdb: "tt1000001", season: 1, episode: 2 };

it("accepts an episode from the catalog", () => {
  const value = { title: "Quiet Harbor", target };
  expect(parseStart({ ...value, title: " Quiet Harbor " })).toEqual({ ok: true, value });
});

it.each([
  null,
  "text",
  { target },
  { title: "", target },
  { title: "a".repeat(201), target },
  { title: "Quiet Harbor", target: { ...target, imdb: "../tt1" } },
  { title: "Quiet Harbor", target: { ...target, season: 0 } },
  { title: "Quiet Harbor", target: { ...target, episode: 1.5 } },
])("rejects %j", (body) => {
  expect(parseStart(body)).toEqual({ ok: false, error: "Choose a series and an episode" });
});

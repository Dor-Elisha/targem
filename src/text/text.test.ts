import { describe, expect, test } from "vitest";
import type { StopReason } from "@/engine/types";
import type { Video } from "@/engine/video";
import type { FailureCode } from "@/lib/failure";
import { directionOf, readLanguage } from "./language";
import { textOf } from "./index";

const en = textOf("en");
const he = textOf("he");
const episode: Video = { title: "Quiet Harbor", target: { imdb: "tt0000001", season: 2, episode: 12 } };
const movie: Video = { title: "Harbor Lantern", target: { imdb: "tt0000101", kind: "movie", year: 2016 } };

/** Every plain text inside an object, with its path. */
function leaves(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => leaves(inner, `${path}.${key}`));
}

test("only a stored choice of Hebrew changes the language", () => {
  expect(readLanguage("he")).toBe("he");
  for (const value of [undefined, "", "fr", "HE"]) expect(readLanguage(value)).toBe("en");
  expect([directionOf("he"), directionOf("en")]).toEqual(["rtl", "ltr"]);
});

test("every plain text is really in its own language", () => {
  for (const [path, text] of leaves(he)) expect(text, path).toMatch(/[א-ת]/);
  for (const [path, text] of leaves(en)) expect(text, path).not.toMatch(/[א-ת]/);
});

describe("names inside Hebrew", () => {
  test("stay in one piece with their punctuation", () => {
    expect(he.name("Harbor!!")).toBe("\u2068Harbor!!\u2069");
    expect(en.name("Harbor!!")).toBe("Harbor!!");
  });

  test("are kept apart from the season, and hold the year of a movie", () => {
    expect(he.video(episode)).toBe("\u2068Quiet Harbor\u2069, עונה 2, פרק 12");
    expect(he.video(movie)).toBe("\u2068Harbor Lantern (2016)\u2069");
    expect(en.video(episode)).toBe("Quiet Harbor, season 2, episode 12");
  });
});

test("a stop is explained by its reason in Hebrew and by its message in English", () => {
  const stop = { reason: "account" as StopReason, message: "The key was rejected." };
  expect(he.stopped.message(stop)).toBe("יש בעיה במפתח או בחשבון של שירות ה־AI.");
  expect(en.stopped.message(stop)).toBe(stop.message);
});

test("a failure with an unknown code still gets a Hebrew sentence", () => {
  const failure = { error: "Something new", code: "something_new" as FailureCode };
  expect(he.failure(failure)).toBe("משהו השתבש. אפשר לנסות שוב");
  expect(en.failure(failure)).toBe("Something new");
});

test("languages have Hebrew names, and unknown codes keep a readable one", () => {
  expect(he.details.missing(["jpn", "ara"])).toContain("ביפנית או בערבית");
  expect(he.details.otherSource("spa")).toContain("מספרדית");
  expect(he.details.timing("pob")).toContain("בפורטוגזית ברזילאית");
  expect(he.details.timing("")).toContain("ב־\u2068unknown language\u2069");
});

test("one episode is counted in words", () => {
  expect(he.home.episodesLeft(1, 3)).toBe("נשאר פרק אחד מתוך 3");
  expect(he.home.episodesLeft(2, 3)).toBe("נשארו 2 מתוך 3 פרקים");
  expect(he.invite.title("Dor", 1)).toBe("הזמנה מ־\u2068Dor\u2069 לתרגם פרק אחד");
  expect(en.invite.title("Dor", 1)).toBe("Dor invited you to translate 1 episode");
});

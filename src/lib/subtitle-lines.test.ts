import { expect, it } from "vitest";
import { recording } from "@/recordings";
import { readProgress } from "./progress";
import { subtitleLines } from "./subtitle-lines";

it("takes the last version of the first corrected lines", () => {
  const { corrections } = readProgress(recording.events);
  const lines = subtitleLines(corrections, 4);
  expect(lines).toHaveLength(4);
  expect(lines[0]).toEqual(["אחזיר את כל הקסם", "שספגתי באגרוף הימני,"]);
  expect(subtitleLines(corrections, 9).at(-1)).toEqual(["האישה חסרת הערך ההיא", "שעמדה בדרכי... היא אמא של—"]);
});

it("has nothing to show without corrections", () => {
  expect(subtitleLines([], 4)).toEqual([]);
});

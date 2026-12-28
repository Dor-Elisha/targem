import { expect, it } from "vitest";
import { cue, shifted, twentyCues as base } from "@tests/fixtures/cues";
import { alignCues, findOffset } from "./align";

it("finds a constant shift", () => {
  expect(findOffset(base, shifted(base, 5100))).toEqual({ shiftMs: -5100, match: 1 });
});

it("prefers the smallest shift on a tie", () => {
  expect(findOffset(base, base)).toEqual({ shiftMs: 0, match: 1 });
});

it("reports no match for an empty file", () => {
  expect(findOffset(base, [])).toEqual({ shiftMs: 0, match: 0 });
});

it("attaches a reference line after correcting its shift", () => {
  const aligned = alignCues(base, { ara: shifted(base, 5100) });
  expect(aligned.map((c) => c.refs.ara)).toEqual(base.map((c) => c.lines));
});

it("ignores a reference line that overlaps by 300 ms or less", () => {
  const extra = cue(99, (base[0]?.endMs ?? 0) - 300, (base[0]?.endMs ?? 0) + 200, "extra");
  const aligned = alignCues(base, { jpn: [...base, extra] });
  expect(aligned[0]?.refs.jpn).toEqual(["Line 1"]);
});

it("leaves out a language with nothing for the cue", () => {
  const aligned = alignCues(base, { jpn: base.slice(1) });
  expect(aligned[0]?.refs).toEqual({});
});

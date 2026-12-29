import { describe, expect, it } from "vitest";
import { cue } from "@tests/fixtures/cues";
import { buildSrt, type HebrewLine } from "./file-rules";
import { parseSrt } from "./srt";

const base = [
  cue(1, 1000, 3000, "Hello."),
  cue(2, 4000, 7000, "How are you?"),
  cue(3, 8000, 11_000, "Fine."),
];

function hebrew(changes: Record<number, string[]> = {}): HebrewLine[] {
  const lines: Record<number, string[]> = { 1: ["שלום."], 2: ["מה שלומך?"], 3: ["בסדר."], ...changes };
  return Object.entries(lines).map(([number, text]) => ({ cue: Number(number), lines: text }));
}

const rules = (problems: { cue: number | null; rule: string }[]) => problems.map((p) => [p.cue, p.rule]);

describe("a valid translation", () => {
  it("keeps timing and wraps Hebrew lines in RLM", () => {
    const out = buildSrt(base, hebrew());
    if (!out.ok) throw new Error("expected a file");
    expect(parseSrt(out.srt).map((c) => c.time)).toEqual(base.map((c) => c.time));
    expect(out.srt).toContain("\u200Fשלום.\u200F");
    expect(out.warnings).toEqual([]);
  });

  it("follows the order of the source, not of the translation", () => {
    const out = buildSrt(base, hebrew().reverse());
    if (!out.ok) throw new Error("expected a file");
    expect(parseSrt(out.srt).map((c) => c.lines)).toEqual([["שלום."], ["מה שלומך?"], ["בסדר."]]);
  });
});

describe("problems that block the file", () => {
  it.each<[string, HebrewLine[], [number, string]]>([
    ["an absent cue", hebrew().filter((l) => l.cue !== 2), [2, "missing"]],
    ["a cue with only blank lines", hebrew({ 2: [" ", ""] }), [2, "missing"]],
    ["a cue that is not in the source", hebrew({ 99: ["עוד"] }), [99, "unknown"]],
    ["a repeated cue", [...hebrew(), { cue: 1, lines: ["שוב"] }], [1, "duplicate"]],
    ["niqqud", hebrew({ 1: ["שָׁלוֹם"] }), [1, "niqqud"]],
    ["Japanese leftovers", hebrew({ 1: ["שלום 影"] }), [1, "source-text"]],
    ["Arabic leftovers", hebrew({ 1: ["שלום أنت"] }), [1, "source-text"]],
    ["a line that would split the file", hebrew({ 1: ["שלום\n\nעולם"] }), [1, "line-break"]],
  ])("rejects %s", (_, lines, expected) => {
    const out = buildSrt(base, lines);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(rules(out.errors)).toEqual([expected]);
  });
});

describe("problems that only warn", () => {
  const oneSecond = [cue(1, 1000, 2000, "x")];
  const long = [cue(1, 1000, 20_000, "x")];
  const warningsFor = (source: typeof base, lines: string[]) => {
    const out = buildSrt(source, [{ cue: 1, lines }]);
    if (!out.ok) throw new Error("expected a file");
    return rules(out.warnings);
  };

  it("three display lines", () => expect(warningsFor(long, ["א", "ב", "ג"])).toEqual([[1, "too-many-lines"]]));
  it("more than 42 characters in a line", () => {
    expect(warningsFor(long, ["א".repeat(43)])).toEqual([[1, "long-line"]]);
    expect(warningsFor(long, ["א".repeat(42)])).toEqual([]);
  });
  it("more than 20 characters a second", () => {
    expect(warningsFor(oneSecond, ["א".repeat(21)])).toEqual([[1, "fast"]]);
    expect(warningsFor(oneSecond, ["א".repeat(20)])).toEqual([]);
  });
  it("no Hebrew at all", () => expect(warningsFor(long, ["Summer Time"])).toEqual([[1, "no-hebrew"]]));
});

it.each(["어디 있었어?", "Где ты был?", "อยู่ที่ไหน", "Πού ήσουν;", "എവിടെ", "কোথায়", "எங்கே", "სად იყავი"])("notices a line that stayed as it was: %s", (line) => {
  const out = buildSrt(base, hebrew({ 2: [line] }));
  if (out.ok) throw new Error("expected errors");
  expect(rules(out.errors)).toEqual([[2, "source-text"]]);
});

it("allows a single Greek letter, as in a name", () => {
  expect(buildSrt(base, hebrew({ 2: ["קרן α"] })).ok).toBe(true);
});

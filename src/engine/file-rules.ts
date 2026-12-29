import type { z } from "zod";
import type { fileProblemSchema } from "./run";
import { parseSrt } from "./srt";
import type { Cue } from "./types";

export type FileProblem = z.infer<typeof fileProblemSchema>;
export type HebrewLine = { cue: number; lines: string[] };
export type BuiltFile =
  | { ok: true; srt: string; warnings: FileProblem[] }
  | { ok: false; errors: FileProblem[]; warnings: FileProblem[] };

const MAX_LINES = 2;
const MAX_LINE_LENGTH = 42;
const MAX_CHARS_PER_SECOND = 20;

const HEBREW_LETTER = /[א-ת]/;
const LATIN_LETTER = /[A-Za-z]/;
const NIQQUD = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/;
/** Text left from the source. A single Greek letter is common in names, so Greek counts from two. */
const SOURCE_SCRIPT =
  /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Hangul}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Cyrillic}\p{Script=Thai}]|\p{Script=Greek}{2}/u;
const LINE_BREAK = /[\r\n]/;
const RLM = "\u200F";

const visibleLines = (line: HebrewLine) => line.lines.map((text) => text.trim()).filter(Boolean);

function findErrors(base: Cue[], hebrew: HebrewLine[]): FileProblem[] {
  const errors: FileProblem[] = [];
  const known = new Set(base.map((cue) => cue.index));
  const seen = new Set<number>();

  for (const line of hebrew) {
    const text = visibleLines(line).join(" ");
    const report = (rule: string, detail = text) => errors.push({ cue: line.cue, rule, detail });
    if (!known.has(line.cue)) report("unknown");
    else if (seen.has(line.cue)) report("duplicate");
    seen.add(line.cue);
    if (NIQQUD.test(text)) report("niqqud");
    if (SOURCE_SCRIPT.test(text)) report("source-text");
    if (LINE_BREAK.test(text)) report("line-break");
  }

  const translated = new Set(hebrew.filter((line) => visibleLines(line).length > 0).map((line) => line.cue));
  for (const cue of base) {
    if (!translated.has(cue.index)) {
      errors.push({ cue: cue.index, rule: "missing", detail: cue.lines.join(" ") });
    }
  }
  return errors;
}

function findWarnings(cue: Cue, lines: string[]): FileProblem[] {
  const warnings: FileProblem[] = [];
  const text = lines.join(" ");
  const warn = (rule: string, detail: string) => warnings.push({ cue: cue.index, rule, detail });

  if (!HEBREW_LETTER.test(text) && LATIN_LETTER.test(text)) warn("no-hebrew", text);
  if (lines.length > MAX_LINES) warn("too-many-lines", `${lines.length} lines`);
  for (const line of lines) {
    if (line.length > MAX_LINE_LENGTH) warn("long-line", `${line.length} characters: ${line}`);
  }
  const seconds = Math.max(1, cue.endMs - cue.startMs) / 1000;
  const speed = text.length / seconds;
  if (speed > MAX_CHARS_PER_SECOND) warn("fast", `${Math.round(speed)} characters a second: ${text}`);
  return warnings;
}

/** Joins the Hebrew text with the source timing, or explains why the file must not be used. */
export function buildSrt(base: Cue[], hebrew: HebrewLine[]): BuiltFile {
  const linesByCue = new Map(hebrew.map((line) => [line.cue, visibleLines(line)]));
  const warnings = base.flatMap((cue) => findWarnings(cue, linesByCue.get(cue.index) ?? []));
  const errors = findErrors(base, hebrew);
  if (errors.length > 0) return { ok: false, errors, warnings };

  const blocks = base.map((cue) => {
    const lines = (linesByCue.get(cue.index) ?? []).map((line) =>
      HEBREW_LETTER.test(line) ? `${RLM}${line}${RLM}` : line,
    );
    return [cue.index, cue.time, ...lines].join("\n");
  });
  const srt = blocks.join("\n\n") + "\n";

  const timing = parseSrt(srt).map((cue) => cue.time);
  if (timing.length !== base.length || timing.some((time, i) => time !== base[i]?.time)) {
    const detail = "The timing differs from the source file";
    return { ok: false, errors: [{ cue: null, rule: "timing", detail }], warnings };
  }
  return { ok: true, srt, warnings };
}

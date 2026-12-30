import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { LocatedFiles } from "@/engine/agents/locate";
import { alignCues } from "@/engine/align";
import { locateCheckpoint } from "@/engine/checkpoints";
import { buildSrt, type FileProblem, type HebrewLine } from "@/engine/file-rules";
import { genderSchema, type GlossaryAdditions } from "@/engine/glossary";
import { clock, languageName, renderCues } from "@/engine/render";
import type { Cue, VideoRef } from "@/engine/types";
import { isMovie } from "@/engine/video";
import { isMissing, replaceFile } from "@/providers/storage/files";
import { parseJson, safe } from "@/providers/storage/stored-json";
import { clean } from "@/terminal/clean";
import { nameOf, positionOf } from "./goal";
import { parseHebrew, ranges } from "./hebrew-text";
import { asData, count, Explained } from "./tools";

export const MAX_LINES_AT_ONCE = 120;
/** Agents cut off the output of a command that is longer than about 30,000. */
const MAX_PART_BYTES = 22_000;
/** A few lines may stay without Hebrew, such as a title. More than this is not a translation. */
const MAX_WITHOUT_HEBREW = 0.1;
const MAX_REPORTED = 40;

const LETTER = /\p{L}/u;
const HEBREW_LETTER = /[א-ת]/;

const RULES: Record<string, string> = {
  duplicate: "is translated twice",
  unknown: "is not in the source",
  niqqud: "has vowel marks",
  "source-text": "still has letters of the source language",
  "no-hebrew": "has no Hebrew, which is right only for a name or a title",
  "too-many-lines": "has more than two lines",
  "long-line": "has a line over 42 characters",
  fast: "is too long to read in time",
};
const describe = ({ cue, rule, detail }: FileProblem) => `#${cue} ${RULES[rule] ?? rule}: ${clean(detail)}`;

function list(title: string, problems: FileProblem[]): string[] {
  if (problems.length === 0) return [];
  const rest = problems.length - MAX_REPORTED;
  return [title, ...problems.slice(0, MAX_REPORTED).map(describe), ...(rest > 0 ? [`and ${rest} more`] : [])];
}

const readOr = async <T>(read: Promise<T>, fallback: T): Promise<T> => {
  try {
    return await read;
  } catch (error) {
    if (isMissing(error)) return fallback;
    throw error;
  }
};

const spelling = z.string().trim().min(1);
/** Only the two spellings are needed. */
const namesSchema = z.object({
  characters: z
    .array(z.object({ source: spelling, hebrew: spelling, gender: genderSchema.default("unknown"), notes: z.string().default("") }))
    .default([]),
  terms: z.array(z.object({ source: spelling, hebrew: spelling })).default([]),
});

/** One episode or movie on its way to Hebrew. The agent writes text files here, and code reads them. */
export class WorkFolder {
  readonly path: string;

  constructor(
    root: string,
    readonly ref: VideoRef,
  ) {
    this.path = path.join(root, "agent", `${safe(ref.imdb)}-${isMovie(ref) ? "movie" : nameOf(positionOf(ref))}`);
  }

  async source(): Promise<LocatedFiles | null> {
    const text = await readOr(readFile(this.file("source.json"), "utf8"), null);
    return text === null ? null : (locateCheckpoint.safeParse(parseJson(text)).data ?? null);
  }

  /** Starts from nothing. What was there before is removed. */
  async create(files: LocatedFiles): Promise<void> {
    await rm(this.path, { recursive: true, force: true });
    await mkdir(this.file("hebrew"), { recursive: true });
    await replaceFile(this.file("source.json"), JSON.stringify(files));
  }

  /** Keeps the finished file beside the work, whatever happens to the other places. Returns its path. */
  async keep(name: string, srt: string): Promise<string> {
    await replaceFile(this.file(name), srt);
    return this.file(name);
  }

  isWritten = async (): Promise<boolean> => (await this.texts()).some(({ text }) => text.trim() !== "");

  /** Everything written so far, from all text files in order of their names. */
  async hebrew(): Promise<HebrewLine[]> {
    return (await this.texts()).flatMap(({ name, text }) => parseHebrew(text, `hebrew/${name}`));
  }

  /** New names. Nothing when the agent wrote no file. */
  async names(): Promise<GlossaryAdditions> {
    const text = await readOr(readFile(this.file("names.json"), "utf8"), "{}");
    const parsed = namesSchema.safeParse(parseJson(text));
    if (!parsed.success) {
      throw new Explained(
        [
          "names.json is not readable. It has to look like this:",
          '{"characters": [{"source": "Nora", "hebrew": "נורה", "gender": "f", "notes": "the baker"}], "terms": [{"source": "storm lantern", "hebrew": "פנס הסערה"}]}',
          "gender is one of m, f, mp, fp, unknown.",
          z.prettifyError(parsed.error),
        ].join("\n"),
      );
    }
    return parsed.data;
  }

  /** What the agent was not sure of, with the time, so that a person can find it in the video. */
  async unsure({ base }: LocatedFiles): Promise<string[]> {
    const text = await readOr(readFile(this.file("unsure.txt"), "utf8"), "");
    return text.split("\n").map(clean).filter(Boolean).map((line) => {
      const [, number, note] = /^#(\d+)\s*(.*)$/.exec(line) ?? [];
      const cue = base[Number(number) - 1];
      return cue ? `#${number} at ${clock(cue.startMs).slice(0, 5)} ${note}` : line;
    });
  }

  private async texts(): Promise<{ name: string; text: string }[]> {
    const names = (await readOr(readdir(this.file("hebrew")), [])).filter((name) => name.endsWith(".txt")).sort();
    return Promise.all(names.map(async (name) => ({ name, text: await readFile(this.file("hebrew", name), "utf8") })));
  }

  private file(...names: string[]): string {
    return path.join(this.path, ...names);
  }
}

export function describeSource({ located, base, refs }: LocatedFiles): string {
  const others = Object.keys(refs).map(languageName);
  return `${count(base.length, "line")} in ${clean(languageName(located.lang))}. For comparison: ${others.join(", ") || "no other language"}.`;
}

/** As many lines as an agent can be shown at once. `last` is the last one that is in the text. */
export function readPart(files: LocatedFiles, from: number, to: number): { text: string; last: number } {
  const { located, base, refs } = files;
  if (to < from) throw new Explained("The second number has to be larger than the first.");
  if (to - from >= MAX_LINES_AT_ONCE) throw new Explained(`Read at most ${MAX_LINES_AT_ONCE} lines at once.`);
  if (from > base.length) throw new Explained(`This ${isMovie(located.target) ? "movie" : "episode"} has ${base.length} lines.`);
  const lines: string[] = [];
  let bytes = 0;
  for (const cue of alignCues(base, refs).slice(from - 1, to)) {
    const line = renderCues([cue], located.lang);
    bytes += Buffer.byteLength(line) + 1;
    if (lines.length > 0 && bytes > MAX_PART_BYTES) break;
    lines.push(line);
  }
  return { text: asData(lines.join("\n")), last: from + lines.length - 1 };
}

export const missingLines = ({ base }: LocatedFiles, hebrew: HebrewLine[]): string => {
  const written = new Set(hebrew.map(({ cue }) => cue));
  return ranges(base.map(({ index }) => index).filter((index) => !written.has(index)));
};

/** `srt` is null when the file must not be saved. `remarks` counts what could be better. */
export type Checked = { srt: string | null; remarks: number; report: string };

/** Lines that say something in the source, and have no Hebrew. */
function withoutHebrew(base: Cue[], hebrew: HebrewLine[]): FileProblem[] {
  const written = new Map(hebrew.map(({ cue, lines }) => [cue, lines.join(" ")]));
  return base.flatMap(({ index, lines }) => {
    const text = written.get(index)?.trim();
    const isLeft = text && LETTER.test(lines.join(" ")) && !HEBREW_LETTER.test(text);
    return isLeft ? [{ cue: index, rule: "no-hebrew", detail: text }] : [];
  });
}

export function checkHebrew({ base }: LocatedFiles, hebrew: HebrewLine[]): Checked {
  const built = buildSrt(base, hebrew);
  const foreign = withoutHebrew(base, hebrew);
  const isTranslated = foreign.length <= Math.ceil(base.length * MAX_WITHOUT_HEBREW);
  const srt = built.ok && isTranslated ? built.srt : null;
  const warnings = [...foreign, ...built.warnings.filter(({ rule }) => rule !== "no-hebrew")];
  const errors = built.ok ? [] : built.errors;
  const missing = ranges(errors.flatMap(({ rule, cue }) => (rule === "missing" && cue !== null ? [cue] : [])));
  const report = [
    srt !== null ? "The file is ready to save." : "The file cannot be saved yet.",
    ...(missing ? [`Missing: ${missing}`] : []),
    ...(isTranslated ? [] : [`${count(foreign.length, "line")} still have to be translated, because they have no Hebrew.`]),
    ...list("Has to be corrected:", errors.filter(({ rule }) => rule !== "missing")),
    ...list("Better to improve, but not necessary:", warnings),
  ].join("\n");
  return { srt, remarks: warnings.length, report };
}

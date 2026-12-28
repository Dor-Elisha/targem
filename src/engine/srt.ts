import type { Cue } from "./types";

const TIMING =
  /^[ \t]*(\d+):(\d\d):(\d\d)[,.](\d{1,3})[ \t]*-->[ \t]*(\d+):(\d\d):(\d\d)[,.](\d{1,3}).*$/gm;
/** The number of the next cue, which sits directly above its timing line. */
const NEXT_INDEX = /(?:^|\n)[ \t]*\d+[ \t]*\n$/;
const MARKUP = /<[^>]+>|\{[^}]*\}/g;
const DIRECTION_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

function toMs(hours = "0", minutes = "0", seconds = "0", fraction = "0"): number {
  const whole = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  return whole * 1000 + Number(fraction.padEnd(3, "0"));
}

/**
 * Reads SubRip text. Anything else, such as an ASS file, yields no cues.
 * Cues are split at their timing lines, because blank lines are often missing or misplaced.
 */
export function parseSrt(source: string): Cue[] {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const timings = [...text.matchAll(TIMING)];

  const cues: Cue[] = [];
  for (const [i, match] of timings.entries()) {
    const next = timings[i + 1];
    const body = text.slice(match.index + match[0].length, next?.index);
    const lines = (next ? body.replace(NEXT_INDEX, "") : body)
      .replace(MARKUP, "")
      .replace(DIRECTION_MARKS, "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    cues.push({
      index: cues.length + 1,
      time: match[0].trim(),
      startMs: toMs(match[1], match[2], match[3], match[4]),
      endMs: toMs(match[5], match[6], match[7], match[8]),
      lines,
    });
  }
  return cues;
}

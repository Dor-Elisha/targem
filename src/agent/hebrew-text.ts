import type { HebrewLine } from "@/engine/file-rules";
import { Explained } from "./tools";

const LINE = /^#(\d+)\s+(\S.*)$/;
const INVISIBLE = /\p{Cf}/gu;

/** Reads "#12 first line | second line". `name` tells where a mistake is. */
export function parseHebrew(text: string, name: string): HebrewLine[] {
  return text.split(/\r?\n/).flatMap((raw, i) => {
    const line = raw.replace(INVISIBLE, "").trim();
    if (!line) return [];
    const [, cue, content] = LINE.exec(line) ?? [];
    if (!cue || !content) {
      throw new Explained(`${name}, line ${i + 1} is not readable. Every line has to look like this: #12 first line | second line`);
    }
    return [{ cue: Number(cue), lines: content.split("|").map((part) => part.trim()) }];
  });
}

/** For example "1-20, 25". The numbers are in order. */
export function ranges(numbers: number[]): string {
  const found: [number, number][] = [];
  for (const number of numbers) {
    const last = found.at(-1);
    if (last && last[1] === number - 1) last[1] = number;
    else found.push([number, number]);
  }
  return found.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(", ");
}

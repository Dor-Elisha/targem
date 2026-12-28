import type { Cue } from "@/engine/types";

function stamp(ms: number): string {
  const pad = (value: number, size = 2) => String(value).padStart(size, "0");
  const seconds = Math.floor(ms / 1000);
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)},${pad(ms % 1000, 3)}`;
}

export function cue(index: number, startMs: number, endMs: number, ...lines: string[]): Cue {
  return { index, time: `${stamp(startMs)} --> ${stamp(endMs)}`, startMs, endMs, lines };
}

/** Moves every cue by the same amount. */
export function shifted(cues: Cue[], ms: number): Cue[] {
  return cues.map((c) => cue(c.index, c.startMs + ms, c.endMs + ms, ...c.lines));
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c) => [c.index, c.time, ...c.lines].join("\n")).join("\n\n") + "\n";
}

const gaps = [900, 2300, 1400, 5200, 700, 3100, 1900, 8000, 1200, 2700];

/** Twenty lines with irregular gaps, so only one shift fits them. */
export const twentyCues: Cue[] = Array.from({ length: 20 }).reduce<Cue[]>((all, _, i) => {
  const previousEnd = all.at(-1)?.endMs ?? 10_000;
  const start = previousEnd + (gaps[i % gaps.length] ?? 1000) + i * 130;
  return [...all, cue(i + 1, start, start + 1800, `Line ${i + 1}`)];
}, []);

import type { Correction } from "./progress";

/** Up to `max` corrected lines to show as subtitles, each in its last version. */
export function subtitleLines(corrections: Correction[], max: number): string[][] {
  const byCue = new Map(corrections.map(({ cue, after }) => [cue, after]));
  return [...byCue.values()].slice(0, max);
}

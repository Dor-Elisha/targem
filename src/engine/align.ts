import { LANGS, type AlignedCue, type Cue, type Lang } from "./types";

const MAX_SHIFT_MS = 30_000;
const SHIFT_STEP_MS = 100;
const START_TOLERANCE_MS = 350;
const MIN_OVERLAP_MS = 300;

type Fit = { shiftMs: number; matches: number; errorMs: number };

function measureFit(baseStarts: number[], otherStarts: number[], shiftMs: number): Fit {
  let next = 0;
  const fit: Fit = { shiftMs, matches: 0, errorMs: 0 };
  for (const start of baseStarts) {
    while ((otherStarts[next] ?? Infinity) + shiftMs < start - START_TOLERANCE_MS) next++;
    const distance = Math.abs((otherStarts[next] ?? Infinity) + shiftMs - start);
    if (distance <= START_TOLERANCE_MS) {
      fit.matches++;
      fit.errorMs += distance;
    }
  }
  return fit;
}

const sortedStarts = (cues: Cue[]) => cues.map((cue) => cue.startMs).sort((a, b) => a - b);

/** The shift to add to `other` so its cues start with those of `base`, and the share that then do. */
export function findOffset(base: Cue[], other: Cue[]): { shiftMs: number; match: number } {
  const baseStarts = sortedStarts(base);
  const otherStarts = sortedStarts(other);
  let best = measureFit(baseStarts, otherStarts, 0);
  // Growing outwards from zero makes the smallest shift win a full tie.
  for (let size = SHIFT_STEP_MS; size <= MAX_SHIFT_MS; size += SHIFT_STEP_MS) {
    for (const shiftMs of [size, -size]) {
      const fit = measureFit(baseStarts, otherStarts, shiftMs);
      const closer = fit.matches === best.matches && fit.errorMs < best.errorMs;
      if (fit.matches > best.matches || closer) best = fit;
    }
  }
  return { shiftMs: best.shiftMs, match: best.matches / Math.max(1, base.length) };
}

/** Attaches to each base cue the lines other languages show at the same moment. */
export function alignCues(base: Cue[], refs: Partial<Record<Lang, Cue[]>>): AlignedCue[] {
  const shiftedRefs = LANGS.flatMap((lang) => {
    const cues = refs[lang];
    return cues ? [{ lang, cues, shiftMs: findOffset(base, cues).shiftMs }] : [];
  });

  return base.map((cue) => {
    const aligned: AlignedCue = { ...cue, refs: {} };
    for (const { lang, cues, shiftMs } of shiftedRefs) {
      const lines = cues
        .filter((ref) => {
          const start = Math.max(cue.startMs, ref.startMs + shiftMs);
          const end = Math.min(cue.endMs, ref.endMs + shiftMs);
          return end - start > MIN_OVERLAP_MS;
        })
        .flatMap((ref) => ref.lines);
      if (lines.length > 0) aligned.refs[lang] = lines;
    }
    return aligned;
  });
}

export type Part = { first: number; last: number };

/** Divides that many cues into the fewest parts of similar size. */
export function divide(cueCount: number, maxSize: number): Part[] {
  const count = Math.ceil(cueCount / maxSize);
  const size = Math.ceil(cueCount / count);
  return Array.from({ length: count }, (_, i) => ({ first: i * size + 1, last: Math.min((i + 1) * size, cueCount) }));
}

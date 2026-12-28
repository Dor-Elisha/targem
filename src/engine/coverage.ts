/** Explains which cues an answer missed, repeated or made up. Returns null when it covers each cue once. */
export function coverageProblem(expected: number[], actual: number[]): string | null {
  const known = new Set(expected);
  const seen = new Set<number>();
  const repeated = new Set<number>();
  for (const cue of actual) {
    if (seen.has(cue)) repeated.add(cue);
    seen.add(cue);
  }
  const groups: [string, number[]][] = [
    ["Missing", expected.filter((cue) => !seen.has(cue))],
    ["Repeated", [...repeated]],
    ["Unknown", [...seen].filter((cue) => !known.has(cue))],
  ];
  const problems = groups
    .filter(([, cues]) => cues.length > 0)
    .map(([label, cues]) => `${label} cues: ${cues.join(", ")}.`);
  return problems.length > 0 ? problems.join(" ") : null;
}

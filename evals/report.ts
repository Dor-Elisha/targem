import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { analyzePrompt } from "@/engine/prompts/analyze";
import { reviewPrompt } from "@/engine/prompts/review";
import { translatePrompt } from "@/engine/prompts/translate";
import type { Evaluation } from "./evaluate";
import { judgePrompt } from "./judge";

const tallySchema = z.object({ passed: z.number(), total: z.number() });
type Tally = z.infer<typeof tallySchema>;

const reportSchema = z.object({
  label: z.string(),
  withReview: z.boolean(),
  isComplete: z.boolean(),
  costUsd: z.number(),
  promptVersions: z.record(z.string(), z.string()),
  categories: z.record(z.string(), tallySchema),
  naturalness: z.number().nullable().describe("The average of a model's grades from 1 to 5"),
  cases: z.array(tallySchema.extend({ id: z.string(), naturalness: z.number().nullable() })),
});
export type Report = z.infer<typeof reportSchema>;

const add = (tallies: Tally[]): Tally => ({
  passed: tallies.reduce((sum, tally) => sum + tally.passed, 0),
  total: tallies.reduce((sum, tally) => sum + tally.total, 0),
});

/** Keeps ids and scores only. Failure texts quote dialogue, so they never reach a file. */
export function summarize(
  evaluation: Evaluation & Pick<Report, "label" | "withReview" | "costUsd">,
): Report {
  const { label, withReview, isComplete, costUsd, results } = evaluation;
  const grades = results.flatMap(({ naturalness }) => (naturalness === null ? [] : [naturalness]));
  const byCategory = Object.entries(Object.groupBy(results, (result) => result.category));
  return {
    label,
    withReview,
    isComplete,
    costUsd,
    promptVersions: {
      analyze: analyzePrompt.version,
      translate: translatePrompt.version,
      review: reviewPrompt.version,
      judge: judgePrompt.version,
    },
    categories: Object.fromEntries(byCategory.map(([category, list]) => [category, add(list)])),
    naturalness: grades.length > 0 ? grades.reduce((a, b) => a + b, 0) / grades.length : null,
    cases: results.map(({ id, passed, total, naturalness }) => ({ id, passed, total, naturalness })),
  };
}

const percent = (tally: Tally | undefined) => (tally?.total ? Math.round((tally.passed / tally.total) * 100) : null);

function compareTallies(name: string, before: Tally | undefined, after: Tally | undefined): string {
  const [from, to] = [percent(before), percent(after)];
  if (from === null || to === null) return `${name}: only in one report`;
  return `${name}: ${from}% → ${to}% (${to >= from ? "+" : ""}${to - from})`;
}

export function compareReports(before: Report, after: Report): string[] {
  const names = new Set([...Object.keys(before.categories), ...Object.keys(after.categories)]);
  const grade = (report: Report) => report.naturalness?.toFixed(1) ?? "none";
  return [
    ...[...names].map((name) => compareTallies(name, before.categories[name], after.categories[name])),
    compareTallies("all", add(before.cases), add(after.cases)),
    `naturalness (graded by a model): ${grade(before)} → ${grade(after)}`,
    `cost: $${before.costUsd.toFixed(2)} → $${after.costUsd.toFixed(2)}`,
  ];
}

export async function saveReport(folder: string, report: Report): Promise<string> {
  const file = path.join(folder, `${report.label}.json`);
  await mkdir(folder, { recursive: true });
  await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
  return file;
}

export async function readReport(folder: string, label: string): Promise<Report> {
  return reportSchema.parse(JSON.parse(await readFile(path.join(folder, `${label}.json`), "utf8")));
}

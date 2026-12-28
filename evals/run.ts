import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { Budget } from "@/engine/budget";
import { AnthropicModel } from "@/providers/anthropic";
import { loadCases } from "./cases";
import { evaluate } from "./evaluate";
import { compareReports, readReport, saveReport, summarize } from "./report";

const { values } = parseArgs({
  options: {
    yes: { type: "boolean", default: false },
    "no-review": { type: "boolean", default: false },
    private: { type: "boolean", default: false },
    label: { type: "string", default: "latest" },
    compare: { type: "string" },
    cap: { type: "string", default: "2" },
  },
});

const root = path.join(import.meta.dirname, "..");
const privateFolder = path.join(root, "data", "evals");
const reports = values.private ? path.join(privateFolder, "reports") : path.join(import.meta.dirname, "reports");

async function runEvaluation(capUsd: number): Promise<void> {
  const cases = await loadCases(path.join(import.meta.dirname, "cases"));
  if (values.private) cases.push(...(await loadCases(privateFolder)));
  if (!values.yes) {
    console.log(`${cases.length} cases, at most $${capUsd.toFixed(2)}. This calls the paid API. Add --yes to start.`);
    return;
  }

  const envFile = path.join(root, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const budget = new Budget(capUsd);
  const ctx = { model: new AnthropicModel(new Anthropic()), budget, emit: () => undefined };
  const withReview = !values["no-review"];
  const evaluation = await evaluate(ctx, cases, { withReview });

  for (const { id, passed, total, failures } of evaluation.results) {
    console.log(`${passed}/${total} ${id}${failures.map((failure) => `\n    ${failure}`).join("")}`);
  }
  const report = summarize({ ...evaluation, label: values.label, withReview, costUsd: budget.spentUsd });
  console.log(`${report.isComplete ? "Complete" : "Incomplete"}, $${report.costUsd.toFixed(2)}`);
  console.log(`Saved to ${path.relative(root, await saveReport(reports, report))}`);
}

async function main(): Promise<void> {
  const labels = [values.label, values.compare ?? "latest"];
  if (!labels.every((label) => /^[a-z0-9-]+$/.test(label))) {
    throw new Error("Use lowercase letters, digits and hyphens in a label");
  }
  const capUsd = Number(values.cap);
  if (!(capUsd > 0)) throw new Error("The cap must be a positive number");

  if (values.yes || !values.compare) await runEvaluation(capUsd);
  if (values.compare) {
    const [before, after] = await Promise.all([readReport(reports, values.compare), readReport(reports, values.label)]);
    console.log([`${values.compare} → ${values.label}`, ...compareReports(before, after)].join("\n"));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

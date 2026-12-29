import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Budget } from "@/engine/budget";
import { chooseModel, createModel, NO_KEY, PROVIDER_IDS } from "@/server/model-choice";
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
    provider: { type: "string" },
  },
});

const root = path.join(import.meta.dirname, "..");
const privateFolder = path.join(root, "data", "evals");
const reports = values.private ? path.join(privateFolder, "reports") : path.join(import.meta.dirname, "reports");

async function runEvaluation(capUsd: number): Promise<void> {
  const cases = await loadCases(path.join(import.meta.dirname, "cases"));
  if (values.private) cases.push(...(await loadCases(privateFolder)));
  const envFile = path.join(root, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const choice = chooseModel(process.env, PROVIDER_IDS.find((id) => id === values.provider));
  const model = choice && createModel(choice);
  if (!values.yes) {
    const limit = model?.prices === null ? "with no limit, because its prices are not known" : `at most $${capUsd.toFixed(2)}`;
    console.log(`${cases.length} cases with ${choice?.model ?? "the model of your key"}, ${limit}. This calls the paid API. Add --yes to start.`);
    return;
  }
  if (!model) throw new Error(NO_KEY);

  const budget = new Budget({ capUsd: model.prices && capUsd, prices: model.prices });
  const ctx = { model, budget, emit: () => undefined };
  const withReview = !values["no-review"];
  const evaluation = await evaluate(ctx, cases, { withReview });

  for (const { id, passed, total, failures } of evaluation.results) {
    console.log(`${passed}/${total} ${id}${failures.map((failure) => `\n    ${failure}`).join("")}`);
  }
  const report = summarize({ ...evaluation, label: values.label, withReview, costUsd: budget.spentUsd });
  console.log(`${report.isComplete ? "Complete" : "Incomplete"}, ${model.prices ? `$${report.costUsd.toFixed(2)}` : "cost not known"}`);
  console.log(`Saved to ${path.relative(root, await saveReport(reports, report))}`);
}

async function main(): Promise<void> {
  const labels = [values.label, values.compare ?? "latest"];
  if (!labels.every((label) => /^[a-z0-9-]+$/.test(label))) {
    throw new Error("Use lowercase letters, digits and hyphens in a label");
  }
  if (values.provider && !PROVIDER_IDS.some((id) => id === values.provider)) {
    throw new Error(`Choose a provider: ${PROVIDER_IDS.join(", ")}`);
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

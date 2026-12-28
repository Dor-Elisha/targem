import { runManager } from "@/server/services";

async function advance(runId: string, attempt: string, isFirst: boolean): Promise<boolean> {
  "use step";
  return runManager().advance(runId, attempt, isFirst);
}
// Saved work is never repeated, so one more try is safe.
advance.maxRetries = 1;

async function abandon(runId: string, attempt: string): Promise<void> {
  "use step";
  await runManager().abandon(runId, attempt);
}

/** Makes every slice of a run a step, so that a run can go on in a new request. A whole episode takes longer than one may last. */
export async function translate(runId: string, attempt: string): Promise<void> {
  "use workflow";
  try {
    for (let isFirst = true; !(await advance(runId, attempt, isFirst)); isFirst = false);
  } catch (error) {
    await abandon(runId, attempt);
    throw error;
  }
}

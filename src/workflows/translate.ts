import { runManager } from "@/server/services";

async function advance(runId: string, isFirst: boolean): Promise<boolean> {
  "use step";
  return runManager().advance(runId, isFirst);
}
// Saved work is never repeated, so one more try is safe.
advance.maxRetries = 1;

async function abandon(runId: string): Promise<void> {
  "use step";
  await runManager().abandon(runId);
}

/** Gives every slice of a run its own request, because a whole episode takes longer than one may last. */
export async function translate(runId: string): Promise<void> {
  "use workflow";
  try {
    for (let isFirst = true; !(await advance(runId, isFirst)); isFirst = false);
  } catch (error) {
    await abandon(runId);
    throw error;
  }
}

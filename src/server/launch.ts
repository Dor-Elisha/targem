import { start } from "workflow/api";
import type { RunManager } from "./run-manager";

type Advancing = Pick<RunManager, "advance" | "abandon">;

/** Does every slice in this process, one after another. */
export async function launchHere(manager: Advancing, id: string, attempt: string): Promise<void> {
  void runToEnd(manager, id, attempt);
}

/** Resolves when nothing is left to do, also after a failure. */
export async function runToEnd(manager: Advancing, id: string, attempt: string): Promise<void> {
  try {
    for (let isFirst = true; !(await manager.advance(id, attempt, isFirst)); isFirst = false);
  } catch (error) {
    // Something that could not be recorded in the run, such as a full disk. It can be resumed.
    console.error(`Run ${id} was cut off:`, error);
    await manager.abandon(id, attempt);
  }
}

/** Spreads the slices over as many requests as they need. */
export async function launchWorkflow(id: string, attempt: string): Promise<void> {
  // Loaded late, because the workflow itself needs the services that launch it.
  const { translate } = await import("@/workflows/translate");
  await start(translate, [id, attempt]);
}

/** A hosted process may stop as soon as it has answered. Tests set the variable to go the same way. */
export const isWorkflowNeeded = (env = process.env): boolean => Boolean(env.VERCEL) || env.TARGEM_LAUNCHER === "workflow";

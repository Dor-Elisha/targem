import { start } from "workflow/api";
import type { RunManager } from "./run-manager";

type Advancing = Pick<RunManager, "advance" | "abandon">;

/** Does every slice in this process, one after another. */
export async function launchHere(manager: Advancing, id: string): Promise<void> {
  void runToEnd(manager, id);
}

async function runToEnd(manager: Advancing, id: string): Promise<void> {
  try {
    for (let isFirst = true; !(await manager.advance(id, isFirst)); isFirst = false);
  } catch (error) {
    // Something that could not be recorded in the run, such as a full disk. It can be resumed.
    console.error(`Run ${id} was cut off:`, error);
    await manager.abandon(id);
  }
}

/** Does every slice in a request of its own. */
export async function launchWorkflow(id: string): Promise<void> {
  // Loaded late, because the workflow itself needs the services that launch it.
  const { translate } = await import("@/workflows/translate");
  await start(translate, [id]);
}

/** A hosted process may stop as soon as it has answered. Tests set the variable to go the same way. */
export const isWorkflowNeeded = (env = process.env): boolean => Boolean(env.VERCEL) || env.TARGEM_LAUNCHER === "workflow";

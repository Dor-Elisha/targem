import type { RunManager } from "./run-manager";

type Advancing = Pick<RunManager, "advance" | "abandon">;

/** Runs every slice in this process, one after another. */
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

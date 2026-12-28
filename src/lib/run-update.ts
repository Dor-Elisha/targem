import type { RunEvent } from "@/engine/types";

/** What a page that follows a run gets each time it asks. */
export type RunUpdate = { events: RunEvent[]; isRunning: boolean };

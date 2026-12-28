import type { RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";

/** What a run page may know. What a run cost and who started it stay on the server. */
export type RunDetails = Omit<RunRecord, "spentUsd" | "capUsd" | "startedBy" | "promptVersions">;
type WithoutCost<T> = T extends unknown ? Omit<T, "costUsd"> : never;
export type VisibleEvent = WithoutCost<RunEvent>;

/** What a page that follows a run gets each time it asks. */
export type RunUpdate = { events: VisibleEvent[]; isRunning: boolean };

export function toRunDetails({ id, title, target, status, stop, uploadStarted, createdAt, summary }: RunRecord): RunDetails {
  return { id, title, target, status, stop, uploadStarted, createdAt, summary };
}

export function toVisibleEvent(event: RunEvent): VisibleEvent {
  if (event.type !== "model_call") return event;
  const { type, agent, inputTokens, cachedTokens, outputTokens, ms, stopReason, at } = event;
  return { type, agent, inputTokens, cachedTokens, outputTokens, ms, stopReason, at };
}

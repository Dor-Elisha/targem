import { runRecordSchema, type RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";
import blackClover from "./black-clover-s02e12.json";

/** A real run as it was stored: its record and every event with the time it happened. */
export type Recording = { run: RunRecord; events: RunEvent[] };

export const recording: Recording = {
  run: runRecordSchema.parse(blackClover.run),
  events: blackClover.events as RunEvent[],
};

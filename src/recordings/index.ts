import { runRecordSchema, type RunRecord } from "@/engine/run";
import { episodeRefSchema, type EpisodeRef, type RunEvent } from "@/engine/types";
import blackClover from "./black-clover-s02e12.json";

/** A real run as it was stored: its record and every event with the time it happened. */
export type Recording = { run: RunRecord & { target: EpisodeRef }; events: RunEvent[] };

export const recording: Recording = {
  run: runRecordSchema.extend({ target: episodeRefSchema }).parse(blackClover.run),
  events: blackClover.events as RunEvent[],
};

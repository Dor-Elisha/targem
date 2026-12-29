import { randomBytes } from "node:crypto";
import { RUN_CAP_USD } from "./budget";
import type { Episode } from "./episode";
import { OWNER, type RunRecord } from "./run";

type NewRunOptions = { startedBy?: string; capUsd?: number | null };

/** A run that has not done anything yet. Its id starts with the time, so ids sort by age. */
export function newRun({ title, target }: Episode, { startedBy = OWNER, capUsd = RUN_CAP_USD }: NewRunOptions = {}): RunRecord {
  const createdAt = new Date().toISOString();
  return {
    id: `${createdAt.slice(0, 19).replace(/\D/g, "")}-${randomBytes(3).toString("hex")}`,
    title,
    target,
    startedBy,
    capUsd,
    spentUsd: 0,
    status: "running",
    stop: null,
    uploadStarted: false,
    createdAt,
    promptVersions: {},
    summary: null,
  };
}

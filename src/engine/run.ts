import { z } from "zod";
import { episodeRefSchema, langSchema } from "./types";

export const evidenceSchema = z.object({ status: z.enum(["confirmed", "unverified"]), detail: z.string() });
export const fileProblemSchema = z.object({ cue: z.number().nullable(), rule: z.string(), detail: z.string() });

/** Older runs could only use English, and did not say so. */
export const sourceLangSchema = z.string().default("eng");

const runSummarySchema = z.object({
  title: z.string(),
  episode: episodeRefSchema,
  cues: z.number(),
  sourceLang: sourceLangSchema,
  evidence: evidenceSchema,
  uncertain: z.array(z.object({ cue: z.number(), time: z.string(), text: z.string(), reason: z.string() })),
  warnings: z.array(fileProblemSchema),
  /** Reference languages that would have helped with gender or meaning but were not available. */
  missingRefs: z.array(langSchema),
  added: z.array(z.string()),
  conflicts: z.array(z.string()),
});

/** Who started a run, when it was not a guest. */
export const OWNER = "owner";

export const runRecordSchema = z.object({
  id: z.string(),
  startedBy: z.string().default(OWNER),
  title: z.string(),
  target: episodeRefSchema,
  /** Null when whoever runs the app pays for it. */
  capUsd: z.number().nullable(),
  spentUsd: z.number(),
  status: z.enum(["running", "interrupted", "stopped", "uploaded"]),
  stop: z
    .object({
      reason: z.enum([
        "no_match",
        "no_subtitles",
        "no_english",
        "already_uploaded",
        "budget",
        "refused",
        "bad_model_output",
        "file_errors",
        "account",
        "provider_error",
      ]),
      message: z.string(),
    })
    .nullable(),
  /** From here on the saved copy may be this run's own. */
  uploadStarted: z.boolean(),
  createdAt: z.string(),
  promptVersions: z.record(z.string(), z.string()),
  summary: runSummarySchema.nullable(),
});

export type RunSummary = z.infer<typeof runSummarySchema>;
export type RunRecord = z.infer<typeof runRecordSchema>;
export type RunStatus = RunRecord["status"];

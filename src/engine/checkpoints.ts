import { z } from "zod";
import type { LocatedFiles } from "./agents/locate";
import { reviewIssueSchema } from "./agents/review";
import { translatedCueSchema } from "./agents/translate";
import { evidenceSchema, fileProblemSchema, sourceLangSchema } from "./run";
import { langSchema, videoRefSchema, type Cue } from "./types";

// What each step saves, so that an interrupted run continues instead of paying again.

const cueSchema: z.ZodType<Cue> = z.object({
  index: z.number(),
  time: z.string(),
  startMs: z.number(),
  endMs: z.number(),
  lines: z.array(z.string()),
});

export const locateCheckpoint: z.ZodType<LocatedFiles> = z.object({
  located: z.object({
    title: z.string(),
    target: videoRefSchema,
    source: videoRefSchema,
    kitsuId: z.string().nullable(),
    fileId: z.string(),
    fileName: z.string().nullable().default(null),
    lang: sourceLangSchema,
    evidence: evidenceSchema,
  }),
  base: z.array(cueSchema),
  refs: z.partialRecord(langSchema, z.array(cueSchema)),
});

export const sceneCheckpoint = z.array(translatedCueSchema);

export const reviewIssuesCheckpoint = z.array(reviewIssueSchema);

/** The issues of one round, and the whole translation after they were fixed. */
export const reviewCheckpoint = z.object({
  issues: reviewIssuesCheckpoint,
  lines: z.array(translatedCueSchema),
});

export const fileCheckpoint = z.object({
  srt: z.string(),
  lines: z.array(translatedCueSchema),
  warnings: z.array(fileProblemSchema),
  /** Cues that were corrected to make the file valid, after the last review. */
  corrected: z.array(z.number()),
});

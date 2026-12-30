import { z } from "zod";

export const episodeRefSchema = z.object({
  imdb: z.string().describe("IMDb id, such as tt1234567"),
  season: z.number().int(),
  episode: z.number().int(),
});
export type EpisodeRef = z.infer<typeof episodeRefSchema>;

export const movieRefSchema = z.object({ imdb: z.string(), kind: z.literal("movie"), year: z.number().int().nullable() });
export type MovieRef = z.infer<typeof movieRefSchema>;

/** Whatever Targem translates in one run. */
export const videoRefSchema = z.union([episodeRefSchema, movieRefSchema]);
export type VideoRef = z.infer<typeof videoRefSchema>;

export type Cue = {
  /** 1-based position in the file; the file's own numbering is ignored. */
  index: number;
  /** The original timing line, copied unchanged into the Hebrew file. */
  time: string;
  startMs: number;
  endMs: number;
  lines: string[];
};

export const LANGS = ["eng", "jpn", "ara", "por", "pob", "fra", "spa", "hin"] as const;
export const langSchema = z.enum(LANGS);
export type Lang = z.infer<typeof langSchema>;

export type AlignedCue = Cue & { refs: Partial<Record<Lang, string[]>> };

export const STEPS = ["locate", "analyze", "translate", "review", "check", "publish"] as const;
export type StepName = (typeof STEPS)[number];

export type RunEventBody =
  | { type: "step"; step: StepName; status: "started" | "done"; summary?: string }
  | {
      type: "model_call";
      agent: AgentName;
      inputTokens: number;
      cachedTokens: number;
      outputTokens: number;
      /** Null when the prices of the model are not known. */
      costUsd: number | null;
      ms: number;
      stopReason: string;
    }
  | { type: "tool_call"; agent: AgentName; tool: string; input: unknown; result: string; isError: boolean }
  /** Scenes of the episode that are translated so far. Starts with none, so the total is known early. */
  | { type: "scene"; done: number; total: number }
  | { type: "review"; round: number; issues: ReviewIssue[] }
  | { type: "fix"; cue: number; before: string[]; after: string[] }
  | { type: "stopped"; reason: StopReason; message: string }
  | { type: "finished" };

export type RunEvent = RunEventBody & { at: string };

export type AgentName = "locate" | "analyze" | "translate" | "review" | "judge";

export type StopReason =
  | "no_match"
  | "no_subtitles"
  /** Only in older runs, which could not use another language. */
  | "no_english"
  | "already_uploaded"
  | "budget"
  | "refused"
  | "bad_model_output"
  | "file_errors"
  /** The key, the account or the model cannot be used, so every other run would stop as well. */
  | "account"
  | "provider_error";

export type ReviewIssue = {
  cue: number;
  kind: "gender" | "meaning" | "term" | "wording" | "readability";
  severity: "high" | "medium" | "low";
  reason: string;
  suggestion: string | null;
};

import { z } from "zod";
import { hasEpisodeNumber } from "@/engine/agents/locate";
import { MAX_CAP_USD, MIN_CAP_USD } from "@/lib/cap";

const capUsd = z
  .number("Choose a cost cap between $0.50 and $20")
  .min(MIN_CAP_USD, "Choose a cost cap between $0.50 and $20")
  .max(MAX_CAP_USD, "Choose a cost cap between $0.50 and $20");

const startSchema = z.object({
  input: z
    .string()
    .trim()
    .max(200, "Use a shorter name")
    .refine(hasEpisodeNumber, "Add an episode number, for example S02E13"),
  replace: z.boolean(),
  capUsd,
});
const resumeSchema = z.object({ capUsd });

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function parse<T>(schema: z.ZodType<T>, body: unknown): Parsed<T> {
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, error: result.error.issues[0]?.message ?? "The request is not valid" };
}

export const parseStart = (body: unknown) => parse(startSchema, body);
export const parseResume = (body: unknown) => parse(resumeSchema, body);

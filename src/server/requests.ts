import { z } from "zod";
import { hasEpisodeNumber } from "@/engine/agents/locate";

const startSchema = z.object({
  input: z
    .string()
    .trim()
    .max(200, "Use a shorter name")
    .refine(hasEpisodeNumber, "Add an episode number, for example S02E13"),
});

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function parse<T>(schema: z.ZodType<T>, body: unknown): Parsed<T> {
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, error: result.error.issues[0]?.message ?? "The request is not valid" };
}

export const parseStart = (body: unknown) => parse(startSchema, body);

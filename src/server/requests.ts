import { z } from "zod";
import type { Episode } from "@/engine/episode";

export const IMDB_ID = /^tt\d{5,12}$/;

const position = z.number().int().positive();
const startSchema: z.ZodType<Episode> = z.object({
  title: z.string().trim().min(1).max(200),
  target: z.object({ imdb: z.string().regex(IMDB_ID), season: position, episode: position }),
});

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseStart(body: unknown): Parsed<Episode> {
  const { success, data } = startSchema.safeParse(body);
  return success ? { ok: true, value: data } : { ok: false, error: "Choose a series and an episode" };
}

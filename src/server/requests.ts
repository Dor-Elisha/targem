import { z } from "zod";
import type { Episode } from "@/engine/episode";
import { MAX_EPISODES } from "@/lib/invites";

export const IMDB_ID = /^tt\d{5,12}$/;

const position = z.coerce.number().int().positive();

/** An episode as it appears in an address. */
export const episodeParams = z.object({ imdb: z.string().regex(IMDB_ID), season: position, episode: position });

const exactPosition = z.number().int().positive();
export const startRequest: z.ZodType<Episode> = z.object({
  title: z.string().trim().min(1).max(200),
  target: z.object({ imdb: z.string().regex(IMDB_ID), season: exactPosition, episode: exactPosition }),
});

export const inviteRequest = z.object({
  name: z.string().trim().min(1).max(60),
  episodes: z.number().int().min(1).max(MAX_EPISODES),
});
export const loginRequest = z.object({ password: z.string().min(1).max(200) });
export const acceptRequest = z.object({ token: z.string().min(1).max(100) });
export const emptyRequest = z.object({});

import { z } from "zod";
import type { MovieRef } from "@/engine/types";
import type { Video } from "@/engine/video";
import { MAX_EPISODES } from "@/lib/invites";

export const IMDB_ID = /^tt\d{5,12}$/;

const position = z.coerce.number().int().positive();

/** An episode as it appears in an address. */
export const episodeParams = z.object({ imdb: z.string().regex(IMDB_ID), season: position, episode: position });

/** A movie as it appears in an address. Its id is enough to find it. */
export const movieParams = z
  .object({ imdb: z.string().regex(IMDB_ID) })
  .transform(({ imdb }): MovieRef => ({ imdb, kind: "movie", year: null }));

const exactPosition = z.number().int().positive();
export const startRequest: z.ZodType<Video> = z.object({
  title: z.string().trim().min(1).max(200),
  target: z.union([
    z.object({ imdb: z.string().regex(IMDB_ID), season: exactPosition, episode: exactPosition }),
    z.object({ imdb: z.string().regex(IMDB_ID), kind: z.literal("movie"), year: z.number().int().min(1800).max(2999).nullable() }),
  ]),
});

export const inviteRequest = z.object({
  name: z.string().trim().min(1).max(60),
  episodes: z.number().int().min(1).max(MAX_EPISODES),
});
export const loginRequest = z.object({ password: z.string().min(1).max(200) });
export const acceptRequest = z.object({ token: z.string().min(1).max(100) });
export const emptyRequest = z.object({});

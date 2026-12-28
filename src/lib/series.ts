import { isSameEpisode } from "@/engine/episode";
import type { EpisodeInfo } from "@/engine/ports";
import type { EpisodeRef } from "@/engine/types";

// What the page and the server share about choosing an episode.

export const MIN_QUERY_LENGTH = 2;

export type SeriesSuggestion = { imdb: string; name: string; year: string | null; poster: string | null };

export interface SeriesCatalog {
  suggestSeries(query: string): Promise<SeriesSuggestion[]>;
  listAllEpisodes(imdb: string): Promise<EpisodeInfo[]>;
}

/** Why an episode cannot be translated. `cloud`: already uploaded, so it can be downloaded. `demo`: not the one the demo plays. */
export type EpisodeBlock = "cloud" | "demo";
export type EpisodeOption = { episode: number; name: string; blockedBy: EpisodeBlock | null };
export type Season = { season: number; episodes: EpisodeOption[] };
export type SeasonsAnswer = { seasons: Season[]; isCloudChecked: boolean };

type Context = {
  imdb: string;
  uploaded: EpisodeRef[];
  now: Date;
  /** When given, every other episode is blocked. */
  only?: EpisodeRef;
};

/** The aired episodes of a series by season. Specials are left out. */
export function groupSeasons(all: EpisodeInfo[], { imdb, uploaded, now, only }: Context): Season[] {
  const today = now.toISOString().slice(0, 10);
  const blockOn = (target: EpisodeRef): EpisodeBlock | null => {
    if (only && !isSameEpisode(only, target)) return "demo";
    return uploaded.some((entry) => isSameEpisode(entry, target)) ? "cloud" : null;
  };
  const seasons = new Map<number, EpisodeOption[]>();
  const aired = all.filter(({ season, episode, released }) => season > 0 && episode > 0 && released && released <= today);
  for (const { season, episode, name } of aired) {
    const episodes = seasons.get(season) ?? [];
    episodes.push({ episode, name, blockedBy: blockOn({ imdb, season, episode }) });
    seasons.set(season, episodes);
  }
  return [...seasons]
    .map(([season, episodes]) => ({ season, episodes: episodes.sort((a, b) => a.episode - b.episode) }))
    .sort((a, b) => a.season - b.season);
}

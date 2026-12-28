import type { EpisodeRef } from "./types";

/** An episode as the viewer chose it in the catalog. */
export type Episode = { title: string; target: EpisodeRef };

export const isSameEpisode = (a: EpisodeRef, b: EpisodeRef): boolean =>
  a.imdb === b.imdb && a.season === b.season && a.episode === b.episode;

/** For example "Quiet Harbor S01E02". */
export function episodeName({ title, target }: Episode): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${title} S${pad(target.season)}E${pad(target.episode)}`;
}

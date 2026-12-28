import type { EpisodeRef } from "@/engine/types";

/** A plain name that every system accepts. Players match it to the video by season and episode. */
export function subtitleFileName({ title, season, episode }: EpisodeRef & { title: string }): string {
  const words = title.replace(/[^A-Za-z0-9]+/g, ".").replace(/^\.|\.$/g, "") || "episode";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${words}.S${pad(season)}E${pad(episode)}.he.srt`;
}

export const subtitlePath = ({ imdb, season, episode }: EpisodeRef): string => `/api/subtitles/${imdb}/${season}/${episode}`;

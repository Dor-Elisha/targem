import type { MovieRef, VideoRef } from "@/engine/types";
import { isMovie } from "@/engine/video";

type Named<T> = T & { title: string };

/** For example "Your Name 2016.he.srt". The year tells movies with the same name apart. */
function movieFileName({ title, year }: Named<MovieRef>): string {
  const plain = title.normalize("NFKD").replace(/[\p{M}'’]/gu, "");
  const words = plain.replace(/[^A-Za-z0-9]+/g, " ").trim() || "Movie";
  return `${words}${year === null ? "" : ` ${year}`}.he.srt`;
}

/** A plain name that every system accepts. Players match an episode to the video by its season and number. */
export function subtitleFileName(video: Named<VideoRef>): string {
  if (isMovie(video)) return movieFileName(video);
  const { title, season, episode } = video;
  const words = title.replace(/[^A-Za-z0-9]+/g, ".").replace(/^\.|\.$/g, "") || "episode";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${words}.S${pad(season)}E${pad(episode)}.he.srt`;
}

export const subtitlePath = (ref: VideoRef): string =>
  isMovie(ref) ? `/api/subtitles/${ref.imdb}` : `/api/subtitles/${ref.imdb}/${ref.season}/${ref.episode}`;

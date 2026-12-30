import type { EpisodeRef, MovieRef, VideoRef } from "./types";

/** An episode or a movie as the viewer chose it in the catalog. */
export type Video = { title: string; target: VideoRef };
export type Episode = { title: string; target: EpisodeRef };
export type Movie = { title: string; target: MovieRef };

export const isMovie = (ref: VideoRef): ref is MovieRef => "kind" in ref;

/** The id alone tells one movie from another. Its year is only a name, and catalogs disagree about it. */
export function isSameVideo(a: VideoRef, b: VideoRef): boolean {
  if (a.imdb !== b.imdb) return false;
  if (isMovie(a) || isMovie(b)) return isMovie(a) && isMovie(b);
  return a.season === b.season && a.episode === b.episode;
}

const movieName = (title: string, { year }: MovieRef) => (year === null ? title : `${title} (${year})`);

/** For example "Quiet Harbor S01E02" or "Harbor Lantern (2016)". */
export function videoName({ title, target }: Video): string {
  if (isMovie(target)) return movieName(title, target);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${title} S${pad(target.season)}E${pad(target.episode)}`;
}

/** The same in words, for example "Quiet Harbor, season 1, episode 2". */
export const videoInWords = ({ title, target }: Video): string =>
  isMovie(target) ? movieName(title, target) : `${title}, season ${target.season}, episode ${target.episode}`;

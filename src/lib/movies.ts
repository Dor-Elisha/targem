import type { LibraryEntry, SubtitleFile } from "@/engine/ports";
import type { MovieRef, VideoRef } from "@/engine/types";
import { isSameVideo } from "@/engine/video";
import type { SeriesCatalog, SeriesSuggestion } from "./series";

// What the website, the terminal and the commands for agents share about movies.

export interface MovieCatalog {
  suggestMovies(query: string): Promise<SeriesSuggestion[]>;
  listSubtitles(ref: VideoRef): Promise<SubtitleFile[]>;
}

/** Without a kind it is a series, as everywhere that has no movies. */
export type Suggestion = SeriesSuggestion & { kind?: "series" | "movie" };

const MAX_SUGGESTIONS = 10;

const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Searches both catalogs at once. An exact name comes first, and otherwise the two take turns. */
export async function suggestTitles(
  query: string,
  series: Pick<SeriesCatalog, "suggestSeries">,
  movies: Pick<MovieCatalog, "suggestMovies"> | null,
): Promise<Suggestion[]> {
  if (!movies) return series.suggestSeries(query);
  const [shows, films] = await Promise.allSettled([series.suggestSeries(query), movies.suggestMovies(query)]);
  const ranked = [
    ...(shows.status === "fulfilled" ? shows.value : []).map((found, rank) => ({ ...found, kind: "series" as const, rank })),
    ...(films.status === "fulfilled" ? films.value : []).map((found, rank) => ({ ...found, kind: "movie" as const, rank })),
  ];
  // One catalog is enough, but "nothing found" is only true when both answered.
  const failure = [shows, films].find((answer) => answer.status === "rejected");
  if (failure && ranked.length === 0) throw failure.reason;
  const isExact = ({ name }: SeriesSuggestion) => Number(plain(name) === plain(query));
  return ranked
    .sort((a, b) => isExact(b) - isExact(a) || a.rank - b.rank)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ imdb, name, year, poster, kind }) => ({ imdb, name, year, poster, kind }));
}

/** Catalogs write a year as "2016", and sometimes as "2016-2018". */
export function yearOf(text: string | null): number | null {
  const year = /^\d{4}/.exec(text ?? "")?.[0];
  return year ? Number(year) : null;
}

/** `unknown`: the subtitle library did not answer. `finished`: already translated here, so it can be downloaded. */
export type MovieStatus = "ready" | "hebrew" | "only_hebrew" | "no_subtitles" | "finished" | "unknown";

/** What the page hears about a chosen movie. */
export type MovieAnswer = { status: MovieStatus };

type Check = { movies: Pick<MovieCatalog, "listSubtitles">; listFinished: () => Promise<LibraryEntry[]> };

async function isFinished(ref: MovieRef, listFinished: Check["listFinished"]): Promise<boolean> {
  try {
    return (await listFinished()).some((entry) => isSameVideo(entry, ref));
  } catch (error) {
    // A run looks again, so a failure here does not block choosing.
    console.error("The finished files could not be listed:", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

/** Looks at what exists for a movie before it is translated. It is free, and no model takes part. */
export async function checkMovie(ref: MovieRef, { movies, listFinished }: Check): Promise<MovieStatus> {
  if (await isFinished(ref, listFinished)) return "finished";
  const files = await movies.listSubtitles(ref).catch(() => null);
  if (!files) return "unknown";
  if (files.length === 0) return "no_subtitles";
  const hebrew = files.filter(({ lang }) => lang === "heb");
  if (hebrew.length === files.length) return "only_hebrew";
  return hebrew.length > 0 ? "hebrew" : "ready";
}

/** True when there is nothing to translate from. */
export const isBlocked = (status: MovieStatus): boolean => status === "no_subtitles" || status === "only_hebrew";

/** What a person is told about each result, one sentence in a line. */
export const MOVIE_NOTES: Record<MovieStatus, string[]> = {
  ready: [],
  hebrew: ["Hebrew subtitles already exist for this movie.", "You can still translate it with Targem."],
  only_hebrew: ["Hebrew subtitles already exist for this movie.", "There are none in another language to translate from."],
  no_subtitles: ["This movie has no subtitles to translate from yet."],
  finished: ["This movie is already translated."],
  unknown: ["We could not check which subtitles exist.", "You can still try to translate it."],
};

export const MOVIE_PATIENCE = ["A movie takes longer than an episode.", "Keep Targem open until it is done."];

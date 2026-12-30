import { z } from "zod";
import type { EpisodeInfo, MovieInfo, SeriesHit, SubtitleFile, SubtitleSource } from "@/engine/ports";
import type { VideoRef } from "@/engine/types";
import { isMovie } from "@/engine/video";
import type { MovieCatalog } from "@/lib/movies";
import type { SeriesCatalog, SeriesSuggestion } from "@/lib/series";
import { fetchText } from "./http";

const MAX_HITS = 8;
const POSTER_ADDRESS = "https://images.metahub.space/";
const BLU_RAY = /blu-?ray|bdrip/i;

type CatalogKind = "series" | "movie";

const cinemetaSearch = z.object({
  metas: z.array(z.object({ id: z.string(), name: z.string(), releaseInfo: z.string().nullish(), poster: z.string().nullish() })).default([]),
});
const cinemetaSeries = z.object({
  meta: z.object({
    name: z.string().nullish(),
    videos: z
      .array(
        z.object({
          season: z.number(),
          episode: z.number().nullish(),
          number: z.number().nullish(),
          name: z.string().nullish(),
          title: z.string().nullish(),
          released: z.string().nullish(),
        }),
      )
      .default([]),
  }),
});
const cinemetaMovie = z.object({
  meta: z.object({
    name: z.string().nullish(),
    year: z.string().nullish(),
    releaseInfo: z.string().nullish(),
    description: z.string().nullish(),
  }),
});
const kitsuSearch = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z.object({
        canonicalTitle: z.string(),
        startDate: z.string().nullish(),
        episodeCount: z.number().nullish(),
      }),
    }),
  ),
});
const subtitleList = z.object({
  subtitles: z
    .array(z.object({ id: z.string(), lang: z.string(), url: z.string(), subtitleFileName: z.string().nullish() }))
    .default([]),
});

/** Finds series and movies in Cinemeta, anime in Kitsu, and subtitles in OpenSubtitles, through Stremio's public addresses. */
export class StremioSource implements SubtitleSource, SeriesCatalog, MovieCatalog {
  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async searchSeries(title: string): Promise<SeriesHit[]> {
    const results = await Promise.allSettled([this.searchCinemeta(title), this.searchKitsu(title)]);
    const hits = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
    const failure = results.find((result) => result.status === "rejected");
    if (hits.length === 0 && failure) throw failure.reason;
    return hits;
  }

  suggestSeries(query: string): Promise<SeriesSuggestion[]> {
    return this.suggest("series", query);
  }

  suggestMovies(query: string): Promise<SeriesSuggestion[]> {
    return this.suggest("movie", query);
  }

  async movieInfo(imdb: string): Promise<MovieInfo | null> {
    const address = `https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(imdb)}.json`;
    const { name, year, releaseInfo, description } = (await this.getJson(address, cinemetaMovie)).meta;
    return name ? { name, year: year ?? releaseInfo ?? null, description: description ?? null } : null;
  }

  private async suggest(kind: CatalogKind, query: string): Promise<SeriesSuggestion[]> {
    const metas = await this.cinemeta(kind, query);
    return metas
      .filter(({ id }) => id.startsWith("tt"))
      .map(({ id, name, releaseInfo, poster }) => ({
        imdb: id,
        name,
        year: releaseInfo ?? null,
        poster: poster?.startsWith(POSTER_ADDRESS) ? poster : null,
      }));
  }

  async listAllEpisodes(imdb: string): Promise<EpisodeInfo[]> {
    return (await this.series(imdb)).videos.map((video) => ({
      season: video.season,
      episode: video.episode ?? video.number ?? 0,
      name: video.name ?? video.title ?? "",
      released: video.released?.slice(0, 10) ?? null,
    }));
  }

  async seriesName(imdb: string): Promise<string | null> {
    return (await this.series(imdb)).name || null;
  }

  async listEpisodes(imdb: string, season: number): Promise<EpisodeInfo[]> {
    const all = await this.listAllEpisodes(imdb);
    return all.filter((episode) => episode.season === season).sort((a, b) => a.episode - b.episode);
  }

  async listSubtitles(ref: VideoRef): Promise<SubtitleFile[]> {
    const id = encodeURIComponent(ref.imdb);
    const position = isMovie(ref) ? `movie/${id}` : `series/${id}:${ref.season}:${ref.episode}`;
    const address = `https://opensubtitles-v3.strem.io/subtitles/${position}.json`;
    const { subtitles } = await this.getJson(address, subtitleList);
    return subtitles
      .map(({ subtitleFileName, ...file }) => ({ ...file, fileName: subtitleFileName ?? "" }))
      .sort((a, b) => Number(BLU_RAY.test(b.fileName)) - Number(BLU_RAY.test(a.fileName)));
  }

  download(file: SubtitleFile): Promise<string> {
    return fetchText(file.url, this.fetchFn);
  }

  private async series(imdb: string) {
    const address = `https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(imdb)}.json`;
    return (await this.getJson(address, cinemetaSeries)).meta;
  }

  private async cinemeta(kind: CatalogKind, title: string) {
    const address = `https://v3-cinemeta.strem.io/catalog/${kind}/top/search=${encodeURIComponent(title)}.json`;
    return (await this.getJson(address, cinemetaSearch)).metas.slice(0, MAX_HITS);
  }

  private async searchCinemeta(title: string): Promise<SeriesHit[]> {
    const metas = await this.cinemeta("series", title);
    return metas.map(({ id, name, releaseInfo }) => ({
      source: "imdb",
      id,
      name,
      year: releaseInfo ?? null,
      episodes: null,
    }));
  }

  private async searchKitsu(title: string): Promise<SeriesHit[]> {
    const query = new URLSearchParams({ "filter[text]": title, "page[limit]": String(MAX_HITS) });
    const { data } = await this.getJson(`https://kitsu.io/api/edge/anime?${query}`, kitsuSearch);
    return data.map(({ id, attributes }) => ({
      source: "kitsu",
      id,
      name: attributes.canonicalTitle,
      year: attributes.startDate?.slice(0, 4) ?? null,
      episodes: attributes.episodeCount ?? null,
    }));
  }

  private async getJson<T>(address: string, schema: z.ZodType<T>): Promise<T> {
    const text = await fetchText(address, this.fetchFn);
    try {
      return schema.parse(JSON.parse(text));
    } catch {
      throw new Error(`${new URL(address).hostname} gave an unexpected answer`);
    }
  }
}

import { z } from "zod";
import type { EpisodeInfo, SeriesHit, SubtitleFile, SubtitleSource } from "@/engine/ports";
import type { EpisodeRef } from "@/engine/types";
import type { SeriesCatalog, SeriesSuggestion } from "@/lib/series";
import { fetchText } from "./http";

const MAX_HITS = 8;
const POSTER_ADDRESS = "https://images.metahub.space/";
const BLU_RAY = /blu-?ray|bdrip/i;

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

/** Finds series in Cinemeta and Kitsu, and subtitles in OpenSubtitles, through Stremio's public addresses. */
export class StremioSource implements SubtitleSource, SeriesCatalog {
  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async searchSeries(title: string): Promise<SeriesHit[]> {
    const results = await Promise.allSettled([this.searchCinemeta(title), this.searchKitsu(title)]);
    const hits = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
    const failure = results.find((result) => result.status === "rejected");
    if (hits.length === 0 && failure) throw failure.reason;
    return hits;
  }

  async suggestSeries(query: string): Promise<SeriesSuggestion[]> {
    const metas = await this.cinemeta(query);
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

  async listSubtitles({ imdb, season, episode }: EpisodeRef): Promise<SubtitleFile[]> {
    const id = `${encodeURIComponent(imdb)}:${season}:${episode}`;
    const address = `https://opensubtitles-v3.strem.io/subtitles/series/${id}.json`;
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

  private async cinemeta(title: string) {
    const address = `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(title)}.json`;
    return (await this.getJson(address, cinemetaSearch)).metas.slice(0, MAX_HITS);
  }

  private async searchCinemeta(title: string): Promise<SeriesHit[]> {
    const metas = await this.cinemeta(title);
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

import { z } from "zod";
import type { EpisodeInfo, SeriesHit, SubtitleFile, SubtitleSource } from "@/engine/ports";
import type { EpisodeRef } from "@/engine/types";
import { fetchText } from "./http";

const MAX_HITS = 8;
const BLU_RAY = /blu-?ray|bdrip/i;

const cinemetaSearch = z.object({
  metas: z.array(z.object({ id: z.string(), name: z.string(), releaseInfo: z.string().nullish() })).default([]),
});
const cinemetaSeries = z.object({
  meta: z.object({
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
export class StremioSource implements SubtitleSource {
  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async searchSeries(title: string): Promise<SeriesHit[]> {
    const results = await Promise.allSettled([this.searchCinemeta(title), this.searchKitsu(title)]);
    const hits = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
    const failure = results.find((result) => result.status === "rejected");
    if (hits.length === 0 && failure) throw failure.reason;
    return hits;
  }

  async listEpisodes(imdb: string, season: number): Promise<EpisodeInfo[]> {
    const address = `https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(imdb)}.json`;
    const { meta } = await this.getJson(address, cinemetaSeries);
    return meta.videos
      .filter((video) => video.season === season)
      .map((video) => ({
        season,
        episode: video.episode ?? video.number ?? 0,
        name: video.name ?? video.title ?? "",
        released: video.released?.slice(0, 10) ?? null,
      }))
      .sort((a, b) => a.episode - b.episode);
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

  private async searchCinemeta(title: string): Promise<SeriesHit[]> {
    const address = `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(title)}.json`;
    const { metas } = await this.getJson(address, cinemetaSearch);
    return metas.slice(0, MAX_HITS).map((meta) => ({
      source: "imdb",
      id: meta.id,
      name: meta.name,
      year: meta.releaseInfo ?? null,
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

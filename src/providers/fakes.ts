import type { Finish, ModelClient, ModelReply, ModelRequest, Prices, TokenUsage } from "@/engine/model";
import type {
  EpisodeInfo,
  Library,
  LibraryEntry,
  SeriesHit,
  SubtitleFile,
  SubtitleSource,
} from "@/engine/ports";
import type { SeriesCatalog, SeriesSuggestion } from "@/lib/series";
import type { AgentName, EpisodeRef } from "@/engine/types";

export type FakeReply = ModelReply | Error | ((request: ModelRequest) => ModelReply);

/** Round prices, so tests can work out a cost by hand. */
export const FAKE_PRICES: Prices = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 };

export const fakeUsage = (values: Partial<TokenUsage> = {}): TokenUsage => ({
  input: 1000,
  output: 200,
  cacheRead: 0,
  cacheWrite: 0,
  ...values,
});

/** A finished reply. Anything that is not a string is sent as JSON. */
export function textReply(value: unknown, finish: Finish = "done"): ModelReply {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return { text, toolCalls: [], finish, usage: fakeUsage(), native: null };
}

/** A reply that asks for one or more tools. */
export function toolReply(calls: { name: string; input: unknown }[], finish: Finish = "tools"): ModelReply {
  const toolCalls = calls.map((call, i) => ({ id: `call_${call.name}_${i}`, ...call }));
  return { text: "", toolCalls, finish, usage: fakeUsage(), native: null };
}

/** Plays back scripted replies, one queue for each agent. */
export class FakeModel implements ModelClient {
  readonly prices = FAKE_PRICES;
  readonly calls: { agent: AgentName; request: ModelRequest }[] = [];

  constructor(private readonly script: Partial<Record<AgentName, FakeReply[]>>) {}

  async send(agent: AgentName, request: ModelRequest): Promise<ModelReply> {
    // The messages keep growing after the call, so what was sent is copied.
    this.calls.push({ agent, request: { ...request, messages: structuredClone(request.messages) } });
    const reply = this.script[agent]?.shift();
    if (!reply) throw new Error(`No scripted reply left for ${agent}`);
    if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply(request) : reply;
  }
}

export type FakeSubtitle = { file: SubtitleFile; ref: EpisodeRef; text: string | Error };

/** A catalog and subtitle library held in memory. */
export class FakeSource implements SubtitleSource, SeriesCatalog {
  constructor(
    private readonly data: {
      series: SeriesHit[];
      episodes: (EpisodeInfo & { imdb: string })[];
      subtitles: FakeSubtitle[];
    },
  ) {}

  async searchSeries(): Promise<SeriesHit[]> {
    return this.data.series;
  }

  async suggestSeries(query: string): Promise<SeriesSuggestion[]> {
    return this.data.series
      .filter(({ source, name }) => source === "imdb" && name.toLowerCase().includes(query.toLowerCase()))
      .map(({ id, name, year }) => ({ imdb: id, name, year, poster: null }));
  }

  async seriesName(imdb: string): Promise<string | null> {
    return this.data.series.find(({ id }) => id === imdb)?.name ?? null;
  }

  async listEpisodes(imdb: string, season: number): Promise<EpisodeInfo[]> {
    return (await this.listAllEpisodes(imdb)).filter((episode) => episode.season === season);
  }

  async listAllEpisodes(imdb: string): Promise<EpisodeInfo[]> {
    return this.data.episodes
      .filter((episode) => episode.imdb === imdb)
      .map(({ season, episode, name, released }) => ({ season, episode, name, released }));
  }

  async listSubtitles({ imdb, season, episode }: EpisodeRef): Promise<SubtitleFile[]> {
    return this.data.subtitles
      .filter(({ ref }) => ref.imdb === imdb && ref.season === season && ref.episode === episode)
      .map(({ file }) => file);
  }

  async download({ id }: SubtitleFile): Promise<string> {
    const text = this.data.subtitles.find(({ file }) => file.id === id)?.text ?? new Error("No such file");
    if (text instanceof Error) throw text;
    return text;
  }
}

/** A library held in memory. It can fail, or serve old copies for a while, like the addon. */
export class FakeLibrary implements Library {
  readonly files = new Map<string, string>();
  readonly titles = new Map<string, string>();
  readonly saves: Parameters<Library["save"]>[0][] = [];
  listError: Error | null = null;
  /** Thrown after the file was stored, as when the connection drops before the answer. */
  saveError: Error | null = null;
  staleReads = 0;

  async list(): Promise<LibraryEntry[]> {
    if (this.listError) throw this.listError;
    return [...this.files.keys()].map((key) => {
      const [imdb = "", season, episode] = key.split(":");
      return { imdb, season: Number(season), episode: Number(episode), title: this.titles.get(key) ?? "" };
    });
  }

  async save(entry: Parameters<Library["save"]>[0]): Promise<void> {
    this.saves.push(entry);
    const key = `${entry.imdb}:${entry.season}:${entry.episode}`;
    this.files.set(key, entry.srt);
    this.titles.set(key, entry.title);
    if (this.saveError) throw this.saveError;
  }

  async read({ imdb, season, episode }: EpisodeRef): Promise<string | null> {
    if (this.staleReads > 0) {
      this.staleReads--;
      return null;
    }
    return this.files.get(`${imdb}:${season}:${episode}`) ?? null;
  }
}

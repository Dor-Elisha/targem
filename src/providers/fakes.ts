import type Anthropic from "@anthropic-ai/sdk";
import type {
  Addon,
  AddonEntry,
  EpisodeInfo,
  ModelClient,
  ModelParams,
  SeriesHit,
  SubtitleFile,
  SubtitleSource,
} from "@/engine/ports";
import type { SeriesCatalog, SeriesSuggestion } from "@/lib/series";
import type { AgentName, EpisodeRef } from "@/engine/types";

export type FakeReply = Anthropic.Message | Error | ((params: ModelParams) => Anthropic.Message);

export function fakeUsage(values: Partial<Anthropic.Usage> = {}): Anthropic.Usage {
  return {
    input_tokens: 1000,
    output_tokens: 200,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
    ...values,
  } as Anthropic.Usage;
}

function message(content: unknown[], stopReason: Anthropic.StopReason): Anthropic.Message {
  return {
    id: "msg_fake",
    type: "message",
    role: "assistant",
    model: "fake",
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: fakeUsage(),
  } as Anthropic.Message;
}

/** A finished reply. Anything that is not a string is sent as JSON. */
export function textReply(value: unknown, stopReason: Anthropic.StopReason = "end_turn"): Anthropic.Message {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return message([{ type: "text", text, citations: null }], stopReason);
}

/** A reply that asks for one or more tools. */
export function toolReply(
  calls: { name: string; input: unknown }[],
  stopReason: Anthropic.StopReason = "tool_use",
): Anthropic.Message {
  const blocks = calls.map((call, i) => ({ type: "tool_use", id: `toolu_${call.name}_${i}`, ...call }));
  return message(blocks, stopReason);
}

/** Plays back scripted replies, one queue for each agent. */
export class FakeModel implements ModelClient {
  readonly calls: { agent: AgentName; params: ModelParams }[] = [];

  constructor(private readonly script: Partial<Record<AgentName, FakeReply[]>>) {}

  async send(agent: AgentName, params: ModelParams): Promise<Anthropic.Message> {
    this.calls.push({ agent, params: structuredClone(params) });
    const reply = this.script[agent]?.shift();
    if (!reply) throw new Error(`No scripted reply left for ${agent}`);
    if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply(params) : reply;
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

/** An addon held in memory. It can fail, or serve old copies for a while, like the real one. */
export class FakeAddon implements Addon {
  readonly files = new Map<string, string>();
  readonly titles = new Map<string, string>();
  readonly uploads: Parameters<Addon["upload"]>[0][] = [];
  listError: Error | null = null;
  /** Thrown after the file was stored, as when the connection drops before the answer. */
  uploadError: Error | null = null;
  staleReads = 0;

  async list(): Promise<AddonEntry[]> {
    if (this.listError) throw this.listError;
    return [...this.files.keys()].map((key) => {
      const [imdb = "", season, episode] = key.split(":");
      return { imdb, season: Number(season), episode: Number(episode), title: this.titles.get(key) ?? "" };
    });
  }

  async upload(entry: Parameters<Addon["upload"]>[0]): Promise<void> {
    this.uploads.push(entry);
    const key = `${entry.imdb}:${entry.season}:${entry.episode}`;
    this.files.set(key, entry.srt);
    this.titles.set(key, entry.title);
    if (this.uploadError) throw this.uploadError;
  }

  async read({ imdb, season, episode }: EpisodeRef): Promise<string | null> {
    if (this.staleReads > 0) {
      this.staleReads--;
      return null;
    }
    return this.files.get(`${imdb}:${season}:${episode}`) ?? null;
  }
}

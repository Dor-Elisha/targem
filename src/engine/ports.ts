import type Anthropic from "@anthropic-ai/sdk";
import type { Budget } from "./budget";
import type { AgentName, EpisodeRef, RunEventBody } from "./types";

export type ModelParams = Omit<Anthropic.MessageCreateParamsNonStreaming, "model" | "stream">;

export interface ModelClient {
  send(agent: AgentName, params: ModelParams): Promise<Anthropic.Message>;
}

/** What every agent needs to work: a model, a spending limit and somewhere to report. */
export type AgentContext = {
  model: ModelClient;
  budget: Budget;
  emit: (event: RunEventBody) => void;
};

export type SeriesHit = {
  source: "imdb" | "kitsu";
  id: string;
  name: string;
  year: string | null;
  episodes: number | null;
};
export type EpisodeInfo = { season: number; episode: number; name: string; released: string | null };
export type SubtitleFile = { id: string; lang: string; fileName: string; url: string };

export interface SubtitleSource {
  searchSeries(title: string): Promise<SeriesHit[]>;
  listEpisodes(imdb: string, season: number): Promise<EpisodeInfo[]>;
  /** Blu-ray files come first. */
  listSubtitles(ref: EpisodeRef): Promise<SubtitleFile[]>;
  download(file: SubtitleFile): Promise<string>;
}

export type AddonEntry = EpisodeRef & { title: string };

export interface Addon {
  list(): Promise<AddonEntry[]>;
  upload(entry: AddonEntry & { srt: string; kitsuId: string | null }): Promise<void>;
  read(ref: EpisodeRef): Promise<string | null>;
}

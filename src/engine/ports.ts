import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import type { Budget } from "./budget";
import type { Glossary } from "./glossary";
import type { RunRecord } from "./run";
import type { AgentName, EpisodeRef, RunEvent, RunEventBody } from "./types";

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

export type LibraryEntry = EpisodeRef & { title: string };

/** Where finished files are kept: a folder on this computer, or a Stremio addon. */
export interface Library {
  list(): Promise<LibraryEntry[]>;
  save(entry: LibraryEntry & { srt: string; kitsuId: string | null }): Promise<void>;
  read(ref: EpisodeRef): Promise<string | null>;
}

export interface RunStore {
  get(id: string): Promise<RunRecord | null>;
  /** Newest first. */
  list(): Promise<RunRecord[]>;
  save(run: RunRecord): Promise<void>;
  /** Null when the checkpoint is missing or does not fit the schema. */
  readCheckpoint<T>(id: string, name: string, schema: z.ZodType<T>): Promise<T | null>;
  writeCheckpoint(id: string, name: string, value: unknown): Promise<void>;
  appendEvent(id: string, event: RunEvent): Promise<void>;
  /** All events, or those from a position on. */
  events(id: string, from?: number): Promise<RunEvent[]>;
}

export interface GlossaryStore {
  /** An empty glossary when the series is new. */
  load(imdb: string, title: string): Promise<Glossary>;
  save(glossary: Glossary): Promise<void>;
}

export type EngineDeps = {
  model: ModelClient;
  source: SubtitleSource;
  library: Library;
  runs: RunStore;
  glossaries: GlossaryStore;
  wait: (ms: number) => Promise<void>;
};

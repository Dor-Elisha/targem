import type { z } from "zod";
import { RunStopped } from "@/engine/errors";
import { glossarySchema, type Glossary } from "@/engine/glossary";
import type { GlossaryStore, RunStore } from "@/engine/ports";
import { runRecordSchema, type RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";
import type { Kv } from "./kv";
import { parseJson, safe, SAFE_NAME } from "./stored-json";

const ALL_RUNS = "runs";
const runKey = (id: string) => `run:${safe(id)}`;
const checkpointKey = (id: string, name: string) => `checkpoint:${safe(id)}:${safe(name)}`;
const eventsKey = (id: string) => `events:${safe(id)}`;
const glossaryKey = (imdb: string) => `glossary:${safe(imdb)}`;

function read<T>(text: string | null, schema: z.ZodType<T>): T | null {
  const parsed = text === null ? null : schema.safeParse(parseJson(text));
  return parsed?.success ? parsed.data : null;
}

/** Runs of the hosted app. */
export class KvRunStore implements RunStore {
  constructor(private readonly kv: Kv) {}

  async get(id: string): Promise<RunRecord | null> {
    return SAFE_NAME.test(id) ? read(await this.kv.get(runKey(id)), runRecordSchema) : null;
  }

  async list(): Promise<RunRecord[]> {
    const ids = await this.kv.members(ALL_RUNS);
    const runs = (await this.kv.getMany(ids.map(runKey))).map((text) => read(text, runRecordSchema));
    return runs.filter((run) => run !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async save(run: RunRecord): Promise<void> {
    await this.kv.set(runKey(run.id), JSON.stringify(run));
    await this.kv.addToSet(ALL_RUNS, run.id);
  }

  async readCheckpoint<T>(id: string, name: string, schema: z.ZodType<T>): Promise<T | null> {
    return read(await this.kv.get(checkpointKey(id, name)), schema);
  }

  async writeCheckpoint(id: string, name: string, value: unknown): Promise<void> {
    await this.kv.set(checkpointKey(id, name), JSON.stringify(value));
  }

  async appendEvent(id: string, event: RunEvent): Promise<void> {
    await this.kv.append(eventsKey(id), JSON.stringify(event));
  }

  async events(id: string, from = 0): Promise<RunEvent[]> {
    return (await this.kv.range(eventsKey(id), from)).map((text) => JSON.parse(text) as RunEvent);
  }
}

export class KvGlossaryStore implements GlossaryStore {
  constructor(private readonly kv: Kv) {}

  async load(imdb: string, title: string): Promise<Glossary> {
    const text = await this.kv.get(glossaryKey(imdb));
    if (text === null) return { imdb, title, characters: [], terms: [] };
    const glossary = read(text, glossarySchema);
    if (!glossary) throw new RunStopped("provider_error", `The stored glossary of ${imdb} is not valid.`);
    return glossary;
  }

  async save(glossary: Glossary): Promise<void> {
    await this.kv.set(glossaryKey(glossary.imdb), JSON.stringify(glossary));
  }
}

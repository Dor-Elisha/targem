import { randomBytes } from "node:crypto";
import { appendFile, mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { RUN_CAP_USD } from "@/engine/budget";
import type { Episode } from "@/engine/episode";
import { RunStopped } from "@/engine/errors";
import { glossarySchema, type Glossary } from "@/engine/glossary";
import type { GlossaryStore, RunStore } from "@/engine/ports";
import { runRecordSchema, type RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

function safe(name: string): string {
  if (!SAFE_NAME.test(name)) throw new Error(`${JSON.stringify(name)} is not a valid name`);
  return name;
}

async function readIfExists(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Replaces the file in one move, so a crash never leaves half of it. */
async function writeJson(file: string, value: unknown): Promise<void> {
  const temporary = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
  await rename(temporary, file);
}

/** Keeps every run in its own folder: the record, the result of each step and a log of events. */
export class FileRunStore implements RunStore {
  private readonly folder: string;

  constructor(root: string) {
    this.folder = path.join(root, "runs");
  }

  async create({ title, target }: Episode): Promise<RunRecord> {
    const createdAt = new Date().toISOString();
    const run: RunRecord = {
      id: `${createdAt.slice(0, 19).replace(/\D/g, "")}-${randomBytes(3).toString("hex")}`,
      title,
      target,
      capUsd: RUN_CAP_USD,
      spentUsd: 0,
      status: "running",
      stop: null,
      uploadStarted: false,
      createdAt,
      promptVersions: {},
      summary: null,
    };
    await this.save(run);
    return run;
  }

  async get(id: string): Promise<RunRecord | null> {
    return SAFE_NAME.test(id) ? this.readCheckpoint(id, "run", runRecordSchema) : null;
  }

  async list(): Promise<RunRecord[]> {
    await mkdir(this.folder, { recursive: true });
    const runs = await Promise.all((await readdir(this.folder)).map((id) => this.get(id)));
    return runs.filter((run) => run !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async save(run: RunRecord): Promise<void> {
    await this.writeCheckpoint(run.id, "run", run);
  }

  async readCheckpoint<T>(id: string, name: string, schema: z.ZodType<T>): Promise<T | null> {
    const text = await readIfExists(this.file(id, `${safe(name)}.json`));
    const json = text === null ? undefined : parseJson(text);
    const parsed = schema.safeParse(json);
    return json !== undefined && parsed.success ? parsed.data : null;
  }

  async writeCheckpoint(id: string, name: string, value: unknown): Promise<void> {
    await writeJson(this.file(id, `${safe(name)}.json`), value);
  }

  async appendEvent(id: string, event: RunEvent): Promise<void> {
    // The leading line break separates this event from one that was cut off.
    await appendFile(this.file(id, "events.jsonl"), `\n${JSON.stringify(event)}`);
  }

  async events(id: string): Promise<RunEvent[]> {
    const text = (await readIfExists(this.file(id, "events.jsonl"))) ?? "";
    return text.split("\n").flatMap((line) => {
      const event = parseJson(line);
      return event === undefined ? [] : [event as RunEvent];
    });
  }

  private file(id: string, name: string): string {
    return path.join(this.folder, safe(id), name);
  }
}

/** One readable JSON file for each series, which the owner may edit and approve by hand. */
export class FileGlossaryStore implements GlossaryStore {
  constructor(private readonly root: string) {}

  async load(imdb: string, title: string): Promise<Glossary> {
    const text = await readIfExists(this.file(imdb));
    if (text === null) return { imdb, title, characters: [], terms: [] };
    const parsed = glossarySchema.safeParse(parseJson(text));
    if (!parsed.success) {
      throw new RunStopped("provider_error", `The glossary file ${imdb}.json is not valid. Correct it and resume.`);
    }
    return parsed.data;
  }

  async save(glossary: Glossary): Promise<void> {
    await writeJson(this.file(glossary.imdb), glossary);
  }

  private file(imdb: string): string {
    return path.join(this.root, "glossaries", `${safe(imdb)}.json`);
  }
}

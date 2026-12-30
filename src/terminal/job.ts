import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { movieRefSchema } from "@/engine/types";
import { isMissing, replaceFile } from "@/providers/storage/files";
import { parseJson } from "@/providers/storage/stored-json";

const seriesJobSchema = z.object({
  imdb: z.string(),
  title: z.string(),
  season: z.number().int(),
  /** Null for the whole season. */
  episode: z.number().int().nullable(),
});
const movieJobSchema = movieRefSchema.extend({ title: z.string() });
const jobSchema = z.union([seriesJobSchema, movieJobSchema]);

export type SeriesJob = z.infer<typeof seriesJobSchema>;
export type Job = z.infer<typeof jobSchema>;

/** Remembers what was being translated, so that it can be continued after the terminal was closed. */
export class JobStore {
  private readonly file: string;

  constructor(root: string) {
    this.file = path.join(root, "terminal.json");
  }

  async load(): Promise<Job | null> {
    try {
      return jobSchema.safeParse(parseJson(await readFile(this.file, "utf8"))).data ?? null;
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async save(job: Job): Promise<void> {
    await replaceFile(this.file, `${JSON.stringify(job, null, 2)}\n`);
  }

  async clear(): Promise<void> {
    await rm(this.file, { force: true });
  }
}

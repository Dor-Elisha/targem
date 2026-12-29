import path from "node:path";
import type { ModelClient } from "@/engine/model";
import type { EngineDeps, GlossaryStore, RunStore } from "@/engine/ports";
import { StremioSource } from "@/providers/catalog";
import { FileLibrary } from "@/providers/file-library";
import { FileLockKv } from "@/providers/file-locks";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import type { Kv } from "@/providers/kv";

export type Stores = { kv: Kv; runs: RunStore; glossaries: GlossaryStore };

/** On a person's own computer everything stays in readable files, which the website and the terminal share. */
export const inFiles = (root: string): Stores => ({
  kv: new FileLockKv(path.join(root, "locks")),
  runs: new FileRunStore(root),
  glossaries: new FileGlossaryStore(root),
});

export const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** What the engine needs to translate with a person's own key into a file. */
export function localDeps(root: string, { runs, glossaries }: Stores, model: ModelClient): EngineDeps {
  return { runs, glossaries, model, source: new StremioSource(), library: new FileLibrary(root), wait: pause };
}

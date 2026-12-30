import path from "node:path";
import type { EngineDeps, GlossaryStore, RunStore } from "@/engine/ports";
import { FileLibrary } from "@/providers/storage/file-library";
import { FileLockKv } from "@/providers/storage/file-locks";
import { FileGlossaryStore, FileRunStore } from "@/providers/storage/file-store";
import type { Kv } from "@/providers/storage/kv";
import { StremioSource } from "@/providers/stremio/catalog";
import { createModel, type ModelChoice } from "./model-choice";

export type Stores = { kv: Kv; runs: RunStore; glossaries: GlossaryStore };

/** On a person's own computer everything stays in readable files, which the website and the terminal share. */
export const inFiles = (root: string): Stores => ({
  kv: new FileLockKv(path.join(root, "locks")),
  runs: new FileRunStore(root),
  glossaries: new FileGlossaryStore(root),
});

/** Ends a call that hangs before the lock of its run is over, so that nobody else can take the run meanwhile. */
export const LOCAL_SLICE_MS = 9 * 60_000;

export const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** What one slice needs to translate with a person's own key into a file. */
export function localDeps(root: string, { runs, glossaries }: Stores, choice: ModelChoice): EngineDeps {
  const model = createModel(choice, AbortSignal.timeout(LOCAL_SLICE_MS));
  return { runs, glossaries, model, source: new StremioSource(), library: new FileLibrary(root), wait: pause };
}

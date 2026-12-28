import "server-only";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { EngineDeps } from "@/engine/ports";
import { StremioAddon } from "@/providers/addon";
import { AnthropicModel } from "@/providers/anthropic";
import { StremioSource } from "@/providers/catalog";
import { createDemoDeps } from "@/providers/demo";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import { readConfig } from "./config";
import { RunManager } from "./run-manager";

function createManager(): RunManager {
  const isDemo = process.env.TARGEM_FAKE === "1";
  const root = isDemo ? mkdtempSync(path.join(tmpdir(), "targem-demo-")) : path.join(process.cwd(), "data");
  const stores = { runs: new FileRunStore(root), glossaries: new FileGlossaryStore(root) };

  if (isDemo) {
    const deps = createDemoDeps(stores);
    return new RunManager(stores.runs, () => deps);
  }
  return new RunManager(stores.runs, (): EngineDeps => {
    const { apiKey, addon } = readConfig();
    return {
      ...stores,
      model: new AnthropicModel(new Anthropic({ apiKey })),
      source: new StremioSource(),
      addon: new StremioAddon(addon),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    };
  });
}

const shared = globalThis as typeof globalThis & { targemRuns?: RunManager };

/** One manager for the whole process: pages, routes and development reloads each load their own modules. */
export function runManager(): RunManager {
  return (shared.targemRuns ??= createManager());
}

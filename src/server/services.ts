import "server-only";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { AddonEntry, EngineDeps } from "@/engine/ports";
import type { SeriesCatalog } from "@/lib/series";
import { StremioAddon } from "@/providers/addon";
import { AnthropicModel } from "@/providers/anthropic";
import { StremioSource } from "@/providers/catalog";
import { createDemoDeps } from "@/providers/demo";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import { readConfig } from "./config";
import { RunManager } from "./run-manager";

type Services = { runs: RunManager; catalog: SeriesCatalog; listUploaded: () => Promise<AddonEntry[]> };

function createServices(): Services {
  const isDemo = process.env.TARGEM_FAKE === "1";
  const root = isDemo ? mkdtempSync(path.join(tmpdir(), "targem-demo-")) : path.join(process.cwd(), "data");
  const stores = { runs: new FileRunStore(root), glossaries: new FileGlossaryStore(root) };

  if (isDemo) {
    const deps = createDemoDeps(stores);
    return {
      runs: new RunManager(stores.runs, () => deps),
      catalog: deps.source,
      listUploaded: () => deps.addon.list(),
    };
  }

  // The catalog needs no settings, so searching works before they are filled in.
  const source = new StremioSource();
  const createDeps = (): EngineDeps => {
    const { apiKey, addon } = readConfig();
    return {
      ...stores,
      model: new AnthropicModel(new Anthropic({ apiKey })),
      source,
      addon: new StremioAddon(addon),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    };
  };
  return {
    runs: new RunManager(stores.runs, createDeps),
    catalog: source,
    listUploaded: async () => createDeps().addon.list(),
  };
}

const shared = globalThis as typeof globalThis & { targem?: Services };

/** One set for the whole process: pages, routes and development reloads each load their own modules. */
const services = (): Services => (shared.targem ??= createServices());

export const runManager = (): RunManager => services().runs;
export const seriesCatalog = (): SeriesCatalog => services().catalog;
export const listUploaded = (): Promise<AddonEntry[]> => services().listUploaded();

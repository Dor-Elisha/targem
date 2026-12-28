import "server-only";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { Episode } from "@/engine/episode";
import type { AddonEntry, EngineDeps } from "@/engine/ports";
import type { SeriesCatalog, SeriesSuggestion } from "@/lib/series";
import { StremioAddon } from "@/providers/addon";
import { AnthropicModel } from "@/providers/anthropic";
import { StremioSource } from "@/providers/catalog";
import { createDemoDeps } from "@/providers/demo";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import { recording } from "@/recordings";
import { readConfig } from "./config";
import { readMode } from "./mode";
import { ReplayRuns } from "./replay";
import { RunManager, type Runs } from "./run-manager";

type DemoRun = Episode & { series: SeriesSuggestion };
type Services = {
  runs: Runs;
  catalog: SeriesCatalog;
  listUploaded: () => Promise<AddonEntry[]>;
  /** The episode the demo plays. Missing when translation is real. */
  demo?: DemoRun;
};

/** Has no model, addon or keys, so nothing can be translated or uploaded. The search is real, since it is free. */
function createDemo(): Services {
  const { title, target } = recording.run;
  const poster = `https://images.metahub.space/poster/small/${target.imdb}/img`;
  return {
    runs: new ReplayRuns(recording),
    catalog: new StremioSource(),
    listUploaded: async () => [],
    demo: { title, target, series: { imdb: target.imdb, name: title, year: "2017", poster } },
  };
}

function createServices(): Services {
  const mode = readMode();
  if (mode === "demo") return createDemo();
  const isFake = mode === "fake";
  const root = isFake ? mkdtempSync(path.join(tmpdir(), "targem-fake-")) : path.join(process.cwd(), "data");
  const stores = { runs: new FileRunStore(root), glossaries: new FileGlossaryStore(root) };

  if (isFake) {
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

export const runManager = (): Runs => services().runs;
export const seriesCatalog = (): SeriesCatalog => services().catalog;
export const listUploaded = (): Promise<AddonEntry[]> => services().listUploaded();
export const demoRun = (): DemoRun | undefined => services().demo;

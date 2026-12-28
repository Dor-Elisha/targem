import "server-only";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { cookies, headers } from "next/headers";
import type { Episode } from "@/engine/episode";
import type { Addon, AddonEntry, EngineDeps, RunStore, GlossaryStore } from "@/engine/ports";
import type { SeriesCatalog, SeriesSuggestion } from "@/lib/series";
import { StremioAddon } from "@/providers/addon";
import { AnthropicModel } from "@/providers/anthropic";
import { StremioSource } from "@/providers/catalog";
import { createDemoDeps } from "@/providers/demo";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import { MemoryKv, type Kv } from "@/providers/kv";
import { KvGlossaryStore, KvRunStore } from "@/providers/kv-store";
import { RedisKv } from "@/providers/redis-kv";
import { recording } from "@/recordings";
import { Access } from "./access";
import { readAddonLink, readConfig, readDatabase, type AddonLink } from "./config";
import { isWorkflowNeeded, launchHere, launchWorkflow } from "./launch";
import { isReplay, ReplayRuns } from "./replay";
import { RunManager, type Runs } from "./run-manager";
import { GUEST_COOKIE, OWNER_COOKIE } from "./session";
import { readSettings, type Settings } from "./settings";
import { identify, type Viewer } from "./viewer";

type DemoRun = Episode & { series: SeriesSuggestion };

/** What one viewer can use. */
export type Services = {
  runs: Runs;
  catalog: SeriesCatalog;
  listUploaded: () => Promise<AddonEntry[]>;
  /** The addon with the finished files. Missing in the demo. */
  addon?: Pick<Addon, "read">;
  /** The episode the demo plays. Missing when translation is real. */
  demo?: DemoRun;
};

/** The parts that can translate, upload and invite. They do not exist in the demo. */
type Real = {
  kv: Kv;
  access: Access;
  manager: RunManager;
  catalog: SeriesCatalog;
  addon: () => Addon;
  addonLink: AddonLink | null;
};
type App = { settings: Settings; demo: Services; real: () => Real };

/**
 * A hosted request may last 300 seconds, and a slice may start up to a minute into one. This leaves time to record what
 * was spent.
 */
const SLICE_MS = 220_000;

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

type Stores = { kv: Kv; runs: RunStore; glossaries: GlossaryStore };

const inDatabase = (kv: Kv): Stores => ({ kv, runs: new KvRunStore(kv), glossaries: new KvGlossaryStore(kv) });
/** On the owner's computer the runs and glossaries stay in readable files. */
const inFiles = (root: string): Stores => ({
  kv: new MemoryKv(),
  runs: new FileRunStore(root),
  glossaries: new FileGlossaryStore(root),
});

function createReal({ mode, access: control }: Settings): Real {
  if (mode === "demo") throw new Error("The demo cannot translate");
  const isFake = mode === "fake";
  const stores = isFake
    ? inDatabase(new MemoryKv())
    : control
      ? inDatabase(RedisKv.connect(readDatabase()))
      : inFiles(path.join(process.cwd(), "data"));
  const { kv, runs, glossaries } = stores;
  const access = new Access(kv);

  let catalog: SeriesCatalog;
  let createDeps: () => EngineDeps;
  if (isFake) {
    const deps = createDemoDeps({ runs, glossaries });
    catalog = deps.source;
    createDeps = () => deps;
  } else {
    // The catalog needs no settings, so searching works before they are filled in.
    const source = new StremioSource();
    catalog = source;
    createDeps = () => {
      const { apiKey, addon } = readConfig();
      return {
        runs,
        glossaries,
        source,
        model: new AnthropicModel(new Anthropic({ apiKey }), AbortSignal.timeout(SLICE_MS)),
        addon: new StremioAddon(addon),
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      };
    };
  }
  const launch = isWorkflowNeeded() ? launchWorkflow : (id: string, attempt: string) => launchHere(manager, id, attempt);
  const manager: RunManager = new RunManager({ runs, access, kv, createDeps, launch });
  const fakeLink = { install: "stremio://addon.example/guest/manifest.json", manifest: "https://addon.example/guest/manifest.json" };
  return { kv, access, manager, catalog, addon: () => createDeps().addon, addonLink: isFake ? fakeLink : readAddonLink() };
}

function createApp(): App {
  const settings = readSettings();
  let real: Real | undefined;
  return { settings, demo: createDemo(), real: () => (real ??= createReal(settings)) };
}

const shared = globalThis as typeof globalThis & { targem?: App };

/** One for the whole process: pages, routes and development reloads each load their own modules. */
const app = (): App => (shared.targem ??= createApp());

export const settings = (): Settings => app().settings;
export const guests = (): Access => app().real().access;
export const database = (): Kv => app().real().kv;
export const runManager = (): RunManager => app().real().manager;

export async function currentViewer(): Promise<Viewer> {
  const [sent, { get }] = await Promise.all([cookies(), headers().then((list) => ({ get: list.get.bind(list) }))]);
  const credentials = {
    host: get("host"),
    ownerSession: sent.get(OWNER_COOKIE)?.value,
    guestToken: sent.get(GUEST_COOKIE)?.value,
  };
  return identify(credentials, settings(), guests);
}

export function servicesFor(viewer: Viewer): Services {
  if (viewer.kind === "visitor") return app().demo;
  const { manager, catalog, addon } = app().real();
  return { runs: manager.as(viewer), catalog, listUploaded: async () => addon().list(), addon: { read: (ref) => addon().read(ref) } };
}

/** A replay can be watched by anyone, also by someone who may translate. */
export const servicesForRun = (viewer: Viewer, id: string): Services => (isReplay(id) ? app().demo : servicesFor(viewer));

export const addonLinkFor = (viewer: Viewer): AddonLink | null =>
  viewer.kind === "visitor" ? null : app().real().addonLink;

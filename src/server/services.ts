import "server-only";
import path from "node:path";
import { cookies, headers } from "next/headers";
import type { Episode } from "@/engine/episode";
import type { EngineDeps, GlossaryStore, Library, LibraryEntry, RunStore } from "@/engine/ports";
import type { SeriesCatalog, SeriesSuggestion } from "@/lib/series";
import { RUN_CAP_USD } from "@/engine/budget";
import { StremioAddon } from "@/providers/addon";
import { StremioSource } from "@/providers/catalog";
import { createDemoDeps } from "@/providers/demo";
import { FileLibrary } from "@/providers/file-library";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import { MemoryKv, type Kv } from "@/providers/kv";
import { KvGlossaryStore, KvRunStore } from "@/providers/kv-store";
import { RedisKv } from "@/providers/redis-kv";
import { recording } from "@/recordings";
import { Access } from "./access";
import { readAddon, readAddonLink, readDatabase, type AddonLink } from "./config";
import { isWorkflowNeeded, launchHere, launchWorkflow } from "./launch";
import { createModel, NO_KEY } from "./model-choice";
import { isReplay, ReplayRuns } from "./replay";
import { RunManager, type Runs } from "./run-manager";
import { GUEST_COOKIE, OWNER_COOKIE } from "./session";
import { modelFor, readSettings, type Settings } from "./settings";
import { SettingsError } from "./settings-error";
import { identify, type Viewer } from "./viewer";

type DemoRun = Episode & { series: SeriesSuggestion };

/** What one viewer can use. */
export type Services = {
  runs: Runs;
  catalog: SeriesCatalog;
  listFinished: () => Promise<LibraryEntry[]>;
  /** The finished files. Missing in the demo. */
  library?: Pick<Library, "read">;
  /** The episode the demo plays. Missing when translation is real. */
  demo?: DemoRun;
};

/** The parts that can translate, save and invite. They do not exist in the demo. */
type Real = {
  kv: Kv;
  access: Access;
  manager: RunManager;
  catalog: SeriesCatalog;
  library: () => Library;
  addonLink: AddonLink | null;
};
type App = { settings: Settings; demo: Services; real: () => Real };

/**
 * A hosted request may last 300 seconds, and a slice may start up to a minute into one. This leaves time to record what
 * was spent.
 */
const HOSTED_SLICE_MS = 220_000;
/** On a computer nothing cuts a request off, so this only ends one that hangs. */
const LOCAL_SLICE_MS = 20 * 60_000;

const DATA = path.join(process.cwd(), "data");

/** Has no model, library or keys, so nothing can be translated or saved. The search is real, since it is free. */
function createDemo(): Services {
  const { title, target } = recording.run;
  const poster = `https://images.metahub.space/poster/small/${target.imdb}/img`;
  return {
    runs: new ReplayRuns(recording),
    catalog: new StremioSource(),
    listFinished: async () => [],
    demo: { title, target, series: { imdb: target.imdb, name: title, year: "2017", poster } },
  };
}

type Stores = { kv: Kv; runs: RunStore; glossaries: GlossaryStore };

const inDatabase = (kv: Kv): Stores => ({ kv, runs: new KvRunStore(kv), glossaries: new KvGlossaryStore(kv) });
/** On a person's own computer everything stays in readable files. */
const inFiles = (root: string): Stores => ({
  kv: new MemoryKv(),
  runs: new FileRunStore(root),
  glossaries: new FileGlossaryStore(root),
});

function createReal(settings: Settings): Real {
  const { mode, access: control } = settings;
  if (mode === "demo") throw new Error("The demo cannot translate");
  const isFake = mode === "fake";
  const stores = isFake
    ? inDatabase(new MemoryKv())
    : control
      ? inDatabase(RedisKv.connect(readDatabase()))
      : inFiles(DATA);
  const { kv, runs, glossaries } = stores;
  const access = new Access(kv);

  let catalog: SeriesCatalog;
  let library: () => Library;
  let createDeps: () => EngineDeps;
  if (isFake) {
    const deps = createDemoDeps({ runs, glossaries });
    catalog = deps.source;
    library = () => deps.library;
    createDeps = () => deps;
  } else {
    // The catalog and the files need no key, so searching and downloading work before one is filled in.
    const source = new StremioSource();
    catalog = source;
    library = control ? () => new StremioAddon(readAddon()) : () => new FileLibrary(DATA);
    createDeps = () => {
      const choice = modelFor(settings);
      if (!choice) throw new SettingsError(NO_KEY);
      return {
        runs,
        glossaries,
        source,
        model: createModel(choice, AbortSignal.timeout(isWorkflowNeeded() ? HOSTED_SLICE_MS : LOCAL_SLICE_MS)),
        library: library(),
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      };
    };
  }
  const launch = isWorkflowNeeded() ? launchWorkflow : (id: string, attempt: string) => launchHere(manager, id, attempt);
  const manager: RunManager = new RunManager({ runs, access, kv, createDeps, launch, capUsd: control ? RUN_CAP_USD : null });
  const fakeLink = { install: "stremio://addon.example/guest/manifest.json", manifest: "https://addon.example/guest/manifest.json" };
  const addonLink = control && (isFake ? fakeLink : readAddonLink());
  return { kv, access, manager, catalog, library, addonLink };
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
  const { manager, catalog, library } = app().real();
  return { runs: manager.as(viewer), catalog, listFinished: async () => library().list(), library: { read: (ref) => library().read(ref) } };
}

/** A replay can be watched by anyone, also by someone who may translate. */
export const servicesForRun = (viewer: Viewer, id: string): Services => (isReplay(id) ? app().demo : servicesFor(viewer));

export const addonLinkFor = (viewer: Viewer): AddonLink | null =>
  viewer.kind === "visitor" ? null : app().real().addonLink;

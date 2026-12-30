import { beforeEach, expect, it, vi } from "vitest";
import { newRun } from "@/engine/new-run";
import { runPipeline } from "@/engine/pipeline";
import { FakeLibrary } from "@/providers/fake/fakes";
import { createInventedDeps } from "@/providers/fake/invented-series";
import { MemoryKv } from "@/providers/storage/kv";
import { KvGlossaryStore, KvRunStore } from "@/providers/storage/kv-store";
import { Access } from "./access";
import { RunManager, type Person } from "./run-manager";
import type { Settings } from "./settings";
import { subtitlesResponse } from "./subtitles";

const local: Settings = { mode: "live", access: null };
const host = "127.0.0.1:3200";
const target = { imdb: "tt0000001", season: 1, episode: 1 };
const guest = (id: string): Person => ({ kind: "guest", guest: { id, name: id, episodes: 1, used: 1, createdAt: "" } });
const [noa, adam] = [guest("noa"), guest("adam")];

let library: FakeLibrary;
let manager: RunManager;

beforeEach(async () => {
  const kv = new MemoryKv();
  const runs = new KvRunStore(kv);
  library = new FakeLibrary();
  const deps = { ...createInventedDeps({ runs, glossaries: new KvGlossaryStore(kv) }, 0), library };
  manager = new RunManager({ runs, access: new Access(kv), kv, createDeps: () => deps, launch: async () => {}, capUsd: null, allowsMovies: false });
  const run = newRun({ title: "Quiet Harbor", target }, { startedBy: "noa" });
  await runs.save(run);
  expect((await runPipeline(deps, run.id)).status).toBe("uploaded");
});

const download = (person: Person = noa, ref = target) =>
  subtitlesResponse(new Request(`http://${host}/api/subtitles`, { headers: { host } }), local, ref, {
    runs: manager.as(person),
    library,
    listFinished: () => library.list(),
  });

async function expectGoodFile(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toBe('attachment; filename="Quiet.Harbor.S01E01.he.srt"');
  expect(await response.text()).toBe(library.saves[0]?.srt);
}

it("gives the file that the library holds, to everyone who may translate", async () => {
  await expectGoodFile(await download());
  await expectGoodFile(await download(adam));
});

it("gives the file the moment the translation ends, before the library lists it", async () => {
  library.isListStale = true;
  await expectGoodFile(await download());
});

it("gives the file when the library lists it but does not serve it yet", async () => {
  library.staleReads = 1;
  await expectGoodFile(await download());
});

it("gives the file while the library does not answer", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  library.listError = new Error("down");
  await expectGoodFile(await download());
  expect((await download(adam)).status).toBe(502);
});

it("prefers the copy in the library, which may have been corrected since", async () => {
  library.files.set("tt0000001:1:1", "corrected");
  expect(await (await download()).text()).toBe("corrected");
});

it("has nothing for an episode that was not translated, or was translated by somebody else a moment ago", async () => {
  expect((await download(noa, { ...target, episode: 2 })).status).toBe(404);
  library.isListStale = true;
  expect((await download(adam)).status).toBe(404);
});

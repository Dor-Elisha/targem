import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { RUN_CAP_USD } from "@/engine/budget";
import { RunStopped } from "@/engine/errors";
import type { EngineDeps } from "@/engine/ports";
import { FakeAddon, FakeModel, FakeSource } from "@/providers/fakes";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import { RunManager } from "./run-manager";

const newRun = { title: "Quiet Harbor", target: { imdb: "tt1000001", season: 1, episode: 2 } };
let runs: FileRunStore;
let addon: FakeAddon;
let deps: EngineDeps;

beforeEach(async () => {
  const root = await mkdtemp(path.join(tmpdir(), "targem-"));
  runs = new FileRunStore(root);
  addon = new FakeAddon();
  addon.listError = new RunStopped("provider_error", "Offline");
  deps = {
    model: new FakeModel({}),
    source: new FakeSource({ series: [], episodes: [], subtitles: [] }),
    addon,
    runs,
    glossaries: new FileGlossaryStore(root),
    wait: async () => undefined,
  };
});

/** Holds the run at its first step until released. */
function hold() {
  const gate = Promise.withResolvers<void>();
  const list = addon.list.bind(addon);
  addon.list = async () => {
    await gate.promise;
    return list();
  };
  return gate.resolve;
}

async function collect(manager: RunManager, id: string, from = 0) {
  const received = [];
  for await (const item of manager.follow(id, from)) received.push(item);
  return received;
}
const idOf = (result: Awaited<ReturnType<RunManager["start"]>>) => {
  if (!result.ok) throw new Error("expected the run to start");
  return result.id;
};

it("starts only one of two runs requested at the same moment", async () => {
  const release = hold();
  const manager = new RunManager(runs, () => deps);
  const [first, second] = await Promise.all([manager.start(newRun), manager.start(newRun)]);
  expect(first.ok).toBe(true);
  expect(second).toEqual({ ok: false, activeId: idOf(first) });
  expect(await runs.list()).toHaveLength(1);
  release();
  await collect(manager, idOf(first));
});

it("sends stored and live events once each, from any point", async () => {
  const release = hold();
  const manager = new RunManager(runs, () => deps);
  const id = idOf(await manager.start(newRun));
  const early = collect(manager, id);
  release();
  const all = await early;
  expect(all.map((item) => item.event.type)).toEqual(["stopped"]);

  await manager.resume(id);
  const resumed = await collect(manager, id);
  expect(resumed.map((item) => [item.id, item.event.type])).toEqual([[0, "stopped"], [1, "stopped"]]);
  expect(await collect(manager, id)).toEqual(resumed);
  expect((await collect(manager, id, 1)).map((item) => item.id)).toEqual([1]);
});

it("is free again when a run ends", async () => {
  const manager = new RunManager(runs, () => deps);
  const id = idOf(await manager.start(newRun));
  await collect(manager, id);
  await expect(manager.get(id)).resolves.toMatchObject({ status: "stopped" });
  await expect(manager.start(newRun)).resolves.toMatchObject({ ok: true });
});

it("shows a run left over from an earlier process as interrupted", async () => {
  const { id } = await runs.create(newRun);
  const manager = new RunManager(runs, () => deps);
  await expect(manager.get(id)).resolves.toMatchObject({ status: "interrupted" });
  await expect(manager.list()).resolves.toMatchObject([{ status: "interrupted" }]);
});

it("resumes any run except a finished or unknown one", async () => {
  const run = await runs.create(newRun);
  const manager = new RunManager(runs, () => deps);
  await expect(manager.resume(run.id)).resolves.toEqual({ ok: true, id: run.id });
  await collect(manager, run.id);

  await runs.save({ ...run, status: "uploaded" });
  await expect(manager.resume(run.id)).resolves.toEqual({ ok: false, activeId: null });
  await expect(manager.resume("unknown")).resolves.toEqual({ ok: false, activeId: null });
  await expect(manager.start(newRun)).resolves.toMatchObject({ ok: true });
});

it("gives a run that reached its limit a new allowance, and only then", async () => {
  const run = await runs.create(newRun);
  const manager = new RunManager(runs, () => deps);
  await runs.save({ ...run, spentUsd: 2.5, status: "stopped", stop: { reason: "provider_error", message: "" } });
  await manager.resume(run.id);
  await collect(manager, run.id);
  await expect(manager.get(run.id)).resolves.toMatchObject({ capUsd: RUN_CAP_USD });

  await runs.save({ ...run, spentUsd: 2.5, status: "stopped", stop: { reason: "budget", message: "" } });
  await manager.resume(run.id);
  await collect(manager, run.id);
  await expect(manager.get(run.id)).resolves.toMatchObject({ capUsd: 2.5 + RUN_CAP_USD });
});

it("creates nothing when the settings are missing", async () => {
  const manager = new RunManager(runs, () => {
    throw new Error("Missing settings");
  });
  await expect(manager.start(newRun)).rejects.toThrow("Missing settings");
  expect(await runs.list()).toEqual([]);
});

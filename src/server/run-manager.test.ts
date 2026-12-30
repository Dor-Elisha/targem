import { beforeEach, expect, it } from "vitest";
import { RUN_CAP_USD } from "@/engine/budget";
import { RunStopped } from "@/engine/errors";
import { newRun } from "@/engine/new-run";
import type { EngineDeps } from "@/engine/ports";
import type { RunRecord } from "@/engine/run";
import { FakeLibrary } from "@/providers/fake/fakes";
import { createInventedDeps } from "@/providers/fake/invented-series";
import { MemoryKv } from "@/providers/storage/kv";
import { KvGlossaryStore, KvRunStore } from "@/providers/storage/kv-store";
import { Access, type Guest } from "./access";
import { RunManager, type Person, type StartResult } from "./run-manager";

const owner: Person = { kind: "owner" };
const asGuest = (guest: Guest): Person => ({ kind: "guest", guest });
const episode = (number = 1, imdb = "tt0000001") => ({ title: "Quiet Harbor", target: { imdb, season: 1, episode: number } });
/** The invented series has no subtitles for this one. */
const withoutSubtitles = episode(12);

let now: number;
let runs: KvRunStore;
let access: Access;
let library: FakeLibrary;
let launched: string[];
let attempts: Map<string, string>;
let manager: RunManager;
let options: ConstructorParameters<typeof RunManager>[0];
let createDeps: () => EngineDeps;

beforeEach(() => {
  now = 0;
  const kv = new MemoryKv(() => now);
  runs = new KvRunStore(kv);
  access = new Access(kv);
  library = new FakeLibrary();
  launched = [];
  attempts = new Map();
  const deps = { ...createInventedDeps({ runs, glossaries: new KvGlossaryStore(kv) }, 0), library };
  createDeps = () => deps;
  const launch = async (id: string, attempt: string) => {
    launched.push(id);
    attempts.set(id, attempt);
  };
  options = { runs, access, kv, createDeps: () => createDeps(), launch, capUsd: RUN_CAP_USD, allowsMovies: false };
  manager = new RunManager(options);
});

const invite = async (episodes = 3) => (await access.invite("Noa", episodes)).guest;
const usage = async () => (await access.list()).map(({ used }) => used);

function idOf(result: StartResult): string {
  if (!result.ok) throw new Error(`expected the run to start: ${result.error}`);
  return result.id;
}

/** Continues the latest attempt. */
const advance = (id: string, isFirst: boolean) => manager.advance(id, attempts.get(id) ?? "", isFirst);

async function finish(id: string): Promise<RunRecord> {
  for (let isFirst = true; !(await advance(id, isFirst)); isFirst = false);
  const run = await runs.get(id);
  if (!run) throw new Error("expected a run");
  return run;
}

const stopWith = async (run: RunRecord, reason: "budget" | "provider_error") => {
  await runs.save({ ...run, spentUsd: 2.5, status: "stopped", stop: { reason, message: "" } });
};

it("launches one of two runs that a guest asked for at the same moment", async () => {
  const mine = manager.as(asGuest(await invite()));
  const [first, second] = await Promise.all([mine.start(episode(1)), mine.start(episode(2, "tt0000002"))]);
  expect(second).toEqual({ ok: false, code: "other_active", activeId: idOf(first), error: "Another episode is being translated" });
  expect(await runs.list()).toHaveLength(1);
  expect(launched).toEqual([idOf(first)]);
});

it("translates a series for one person at a time, without telling who", async () => {
  const [noa, amit] = [manager.as(asGuest(await invite())), manager.as(asGuest(await invite()))];
  const first = idOf(await noa.start(episode(1)));
  const refused = { ok: false, code: "series_busy", activeId: null, error: "This series is being translated right now. Try again in a few minutes" };
  await expect(amit.start(episode(2))).resolves.toEqual(refused);
  await expect(amit.start(episode(1, "tt0000002"))).resolves.toMatchObject({ ok: true });
  await finish(first);
  await expect(noa.start(episode(3))).resolves.toMatchObject({ ok: true });
});

it("counts an episode once its subtitles were found, and stops at the last one", async () => {
  const guest = await invite(1);
  const mine = manager.as(asGuest(guest));
  const failed = await finish(idOf(await mine.start(withoutSubtitles)));
  expect(failed.stop?.reason).toBe("no_subtitles");
  expect(await usage()).toEqual([0]);

  const id = idOf(await mine.start(episode(1)));
  expect(await usage()).toEqual([0]);
  await advance(id, true);
  expect(await usage()).toEqual([1]);
  expect((await finish(id)).status).toBe("uploaded");
  expect(await usage()).toEqual([1]);

  const noneLeft = { ok: false, code: "no_episodes_left", activeId: null, error: "You have used all your episodes" };
  await expect(mine.start(episode(2))).resolves.toEqual(noneLeft);
  // The run that found no subtitles was never counted, so it cannot be used to get another episode.
  await expect(mine.resume(failed.id)).resolves.toEqual(noneLeft);
  await expect(manager.as(owner).start(episode(2))).resolves.toMatchObject({ ok: true });
});

it("lets a guest resume a counted run without counting it again", async () => {
  const mine = manager.as(asGuest(await invite(1)));
  const id = idOf(await mine.start(episode(1)));
  await advance(id, true);
  now += 601_000;
  await expect(mine.get(id)).resolves.toMatchObject({ status: "interrupted" });
  await expect(mine.resume(id)).resolves.toEqual({ ok: true, id });
  expect((await finish(id)).status).toBe("uploaded");
  expect(await usage()).toEqual([1]);
});

it("raises the limit of a run only for the owner, and only when it was reached", async () => {
  const guest = await invite();
  const run = newRun(episode(), { startedBy: guest.id });
  await stopWith(run, "budget");
  await expect(manager.as(asGuest(guest)).resume(run.id)).resolves.toMatchObject({ ok: false, code: "over_limit", error: expect.stringContaining("one run allows") });
  expect(launched).toEqual([]);

  await expect(manager.as(owner).resume(run.id)).resolves.toMatchObject({ ok: true });
  await expect(runs.get(run.id)).resolves.toMatchObject({ capUsd: 2.5 + RUN_CAP_USD, status: "running", startedBy: guest.id });
  await finish(run.id);

  const other = newRun(episode(3));
  await stopWith(other, "provider_error");
  await manager.as(owner).resume(other.id);
  await expect(runs.get(other.id)).resolves.toMatchObject({ capUsd: RUN_CAP_USD });
});

it("shows guests their own runs and the owner all of them", async () => {
  const [noa, amit] = [await invite(), await invite()];
  const id = idOf(await manager.as(asGuest(noa)).start(episode()));
  await finish(id);
  const stranger = manager.as(asGuest(amit));
  await expect(stranger.get(id)).resolves.toBeNull();
  await expect(stranger.list()).resolves.toEqual([]);
  await expect(stranger.events(id)).resolves.toEqual([]);
  await expect(stranger.resume(id)).resolves.toMatchObject({ ok: false, activeId: null });
  await expect(manager.as(owner).list()).resolves.toMatchObject([{ id }]);
  await expect(manager.as(asGuest(noa)).get(id)).resolves.toMatchObject({ status: "uploaded" });
});

it("keeps a long run alive by renewing its place with every slice", async () => {
  const mine = manager.as(owner);
  const id = idOf(await mine.start(episode()));
  await advance(id, true);
  now += 500_000;
  await advance(id, false);
  now += 500_000;
  await expect(mine.get(id)).resolves.toMatchObject({ status: "running" });
});

it("drops a late slice of a run whose place was taken", async () => {
  const mine = manager.as(owner);
  const old = idOf(await mine.start(episode(1)));
  now += 601_000;
  const current = idOf(await mine.start(episode(2)));
  await expect(advance(old, false)).resolves.toBe(true);
  await expect(runs.events(old)).resolves.toEqual([]);
  await expect(mine.get(current)).resolves.toMatchObject({ status: "running" });
});

it("does not resume a run that is active, finished or unknown", async () => {
  const mine = manager.as(owner);
  const id = idOf(await mine.start(episode()));
  await expect(mine.resume(id)).resolves.toMatchObject({ ok: false, activeId: id });
  await finish(id);
  await expect(mine.resume(id)).resolves.toMatchObject({ ok: false, activeId: null });
  await expect(mine.resume("unknown")).resolves.toMatchObject({ ok: false, code: "cannot_resume", activeId: null });
  expect(launched).toEqual([id]);
});

it("is free again when a run stops or could not be launched", async () => {
  library.listError = new RunStopped("provider_error", "Offline");
  const mine = manager.as(owner);
  expect((await finish(idOf(await mine.start(episode())))).status).toBe("stopped");

  const launch = async () => Promise.reject(new Error("queue"));
  const broken = new RunManager({ runs, access, kv: new MemoryKv(), createDeps, launch, capUsd: RUN_CAP_USD, allowsMovies: false });
  await expect(broken.as(owner).start(episode())).rejects.toThrow("queue");
  expect((await broken.as(owner).list()).map(({ status }) => status).sort()).toEqual(["interrupted", "stopped"]);
  await expect(broken.as(owner).start(episode())).rejects.toThrow("queue");
});

it("creates nothing when the settings are missing", async () => {
  createDeps = () => {
    throw new Error("Missing settings");
  };
  await expect(manager.as(owner).start(episode())).rejects.toThrow("Missing settings");
  expect(await runs.list()).toEqual([]);
});

it("ends an attempt that was cut off once the run was resumed", async () => {
  const mine = manager.as(owner);
  const id = idOf(await mine.start(episode()));
  const old = attempts.get(id) ?? "";
  await advance(id, true);
  now += 601_000;
  await mine.resume(id);
  const before = await runs.events(id);
  await expect(manager.advance(id, old, false)).resolves.toBe(true);
  await manager.abandon(id, old);
  await expect(runs.events(id)).resolves.toEqual(before);
  await expect(mine.get(id)).resolves.toMatchObject({ status: "running" });
  expect((await finish(id)).status).toBe("uploaded");
});

it("continues after a long pause when nobody took its place", async () => {
  const id = idOf(await manager.as(owner).start(episode()));
  await advance(id, true);
  now += 3_600_000;
  expect((await finish(id)).status).toBe("uploaded");
});

it("limits searches that find nothing, until the next day", async () => {
  const mine = manager.as(asGuest(await invite(1)));
  for (let i = 0; i < 11; i++) await finish(idOf(await mine.start(withoutSubtitles)));
  await expect(mine.start(withoutSubtitles)).resolves.toMatchObject({ ok: false, code: "daily_limit", error: expect.stringContaining("tomorrow") });
  now += 24 * 60 * 60 * 1000;
  await expect(mine.start(episode())).resolves.toMatchObject({ ok: true });
});

it("does not call a run interrupted when it ended between two reads", async () => {
  const id = idOf(await manager.as(owner).start(episode()));
  const running = await runs.get(id);
  await finish(id);
  const get = runs.get.bind(runs);
  let reads = 0;
  runs.get = async (asked) => (reads++ === 0 ? running : get(asked));
  await expect(manager.as(owner).get(id)).resolves.toMatchObject({ status: "uploaded" });
});

it("has no cap when the person who runs it pays, also for a run that once had one", async () => {
  const kv = new MemoryKv();
  const launch = async () => undefined;
  const mine = new RunManager({ runs, access, kv, createDeps: () => createDeps(), launch, capUsd: null, allowsMovies: true }).as(owner);
  const run = { ...newRun(episode(1)), spentUsd: 2.9, status: "stopped" } as const;
  await runs.save({ ...run, stop: { reason: "budget", message: "" } });
  await expect(mine.resume(run.id)).resolves.toMatchObject({ ok: true });
  await expect(runs.get(run.id)).resolves.toMatchObject({ capUsd: null });
  await kv.release("lock:by:owner", (await kv.get("lock:by:owner")) ?? "");
  const started = idOf(await mine.start(episode(2, "tt0000002")));
  await expect(runs.get(started)).resolves.toMatchObject({ capUsd: null });
});

const movie = { title: "Harbor Lantern", target: { imdb: "tt0000101", kind: "movie" as const, year: 2016 } };

it("refuses a movie where only episodes are translated, from guests and from the owner", async () => {
  for (const person of [owner, asGuest(await invite())]) {
    await expect(manager.as(person).start(movie)).resolves.toEqual({
      ok: false,
      code: "movies_local_only",
      activeId: null,
      error: "Movies can only be translated on your own computer",
    });
  }
  expect(await runs.list()).toEqual([]);
  expect(launched).toEqual([]);
});

it("translates a movie where that is allowed, and names it while it runs", async () => {
  manager = new RunManager({ ...options, allowsMovies: true });
  const id = idOf(await manager.as(owner).start(movie));
  await expect(manager.as(owner).start(episode())).resolves.toEqual({ ok: false, code: "other_active", activeId: id, error: "Another movie is being translated" });
  await expect(finish(id)).resolves.toMatchObject({ status: "uploaded", target: movie.target });
});

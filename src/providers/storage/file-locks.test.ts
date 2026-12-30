import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { FileLockKv } from "./file-locks";

let folder: string;
let website: FileLockKv;
let terminal: FileLockKv;

beforeEach(async () => {
  folder = path.join(await mkdtemp(path.join(tmpdir(), "targem-locks-")), "locks");
  website = new FileLockKv(folder);
  terminal = new FileLockKv(folder);
});
afterEach(() => rm(path.dirname(folder), { recursive: true }));

it("shows a lock to another process", async () => {
  expect(await website.hold(["lock:by:owner"], "1", 60)).toBe(true);
  expect(await terminal.hold(["lock:by:owner"], "2", 60)).toBe(false);
  expect(await terminal.getMany(["lock:by:owner", "lock:none"])).toEqual(["1", null]);
  await terminal.release("lock:by:owner", "2");
  expect(await terminal.get("lock:by:owner")).toBe("1");
  await website.release("lock:by:owner", "1");
  expect(await terminal.hold(["lock:by:owner"], "2", 60)).toBe(true);
});

it("gives a lock to one of two processes that ask together", async () => {
  const answers = await Promise.all([website.hold(["lock:x"], "1", 60), terminal.hold(["lock:x"], "2", 60)]);
  expect(answers.filter(Boolean)).toHaveLength(1);
});

it("gives back what it took when one of the locks is held", async () => {
  await terminal.hold(["lock:y"], "2", 60);
  expect(await website.hold(["lock:x", "lock:y"], "1", 60)).toBe(false);
  expect(await terminal.get("lock:x")).toBeNull();
});

it("lets the holder renew, and keeps an older lock when a later one is refused", async () => {
  await website.hold(["lock:x"], "1", 60);
  expect(await website.hold(["lock:x"], "1", 60)).toBe(true);
  await terminal.hold(["lock:y"], "2", 60);
  expect(await website.hold(["lock:x", "lock:y"], "1", 60)).toBe(false);
  expect(await terminal.get("lock:x")).toBe("1");
});

it("is free after its time", async () => {
  let now = 0;
  const kv = new FileLockKv(folder, () => now);
  await kv.hold(["lock:x"], "1", 10);
  now = 9_999;
  expect(await kv.hold(["lock:x"], "2", 10)).toBe(false);
  now = 10_000;
  expect(await kv.get("lock:x")).toBeNull();
  expect(await kv.hold(["lock:x"], "2", 10)).toBe(true);
});

it("is free at once when its process is gone, or its file is damaged", async () => {
  const { pid } = spawnSync(process.execPath, ["-e", ""]);
  await website.hold(["lock:x"], "1", 60);
  const [name = ""] = await readdir(folder);
  await writeFile(path.join(folder, name), JSON.stringify({ value: "1", pid, expiresAt: Date.now() + 60_000 }));
  expect(await terminal.get("lock:x")).toBeNull();
  expect(await terminal.hold(["lock:x"], "2", 60)).toBe(true);
  await writeFile(path.join(folder, name), "{");
  expect(await website.hold(["lock:x"], "1", 60)).toBe(true);
});

it("does not remove a lock that someone took while an old one was looked at", async () => {
  let now = 0;
  const [first, second] = [new FileLockKv(folder, () => now), new FileLockKv(folder, () => now)];
  for (let round = 1; round <= 50; round++) {
    await first.hold(["lock:x"], `old ${round}`, 1);
    now += 1000;
    const answers = await Promise.all([
      first.hold(["lock:x"], `a ${round}`, 1),
      second.get("lock:x"),
      second.hold(["lock:x"], `b ${round}`, 1),
    ]);
    expect([answers[0], answers[2]].filter(Boolean)).toHaveLength(1);
    now += 1000;
  }
});

it("keeps everything else in memory", async () => {
  await website.set("guest", "a");
  await website.increment("starts", 60);
  expect(await website.getMany(["guest"])).toEqual(["a"]);
  expect(existsSync(folder)).toBe(false);
});

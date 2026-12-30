import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { JobStore } from "./job";

it("remembers what was being translated", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "targem-job-"));
  const jobs = new JobStore(root);
  const job = { imdb: "tt1234567", title: "Black Clover", season: 2, episode: null };
  expect(await jobs.load()).toBeNull();
  await jobs.save(job);
  expect(await new JobStore(root).load()).toEqual(job);
  const movie = { imdb: "tt1234568", title: "Harbor Lantern", kind: "movie" as const, year: null };
  await jobs.save(movie);
  expect(await jobs.load()).toEqual(movie);
  await writeFile(path.join(root, "terminal.json"), "{");
  expect(await jobs.load()).toBeNull();
  await jobs.clear();
  await jobs.clear();
  expect(await jobs.load()).toBeNull();
  await rm(root, { recursive: true });
});

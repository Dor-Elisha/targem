import { appendFile, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { glossary } from "@tests/fixtures/episode";
import { FileGlossaryStore, FileRunStore } from "./file-store";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "targem-"));
});
const newRun = { title: "Quiet Harbor", target: { imdb: "tt1000001", season: 2, episode: 1 } };

describe("runs", () => {
  it("creates, saves and lists runs, newest first", async () => {
    const runs = new FileRunStore(root);
    await expect(runs.list()).resolves.toEqual([]);
    const first = await runs.create(newRun);
    const second = await runs.create({ ...newRun, title: "Quiet Harbor S02E02" });
    await runs.save({ ...first, createdAt: "2020-01-01T00:00:00.000Z", spentUsd: 1.5 });
    expect((await runs.list()).map((run) => run.id)).toEqual([second.id, first.id]);
    await expect(runs.get(first.id)).resolves.toMatchObject({ ...newRun, spentUsd: 1.5, status: "running" });
  });

  it("finds nothing for an unknown id or one that leaves the folder", async () => {
    const runs = new FileRunStore(root);
    await writeFile(path.join(root, "run.json"), "{}");
    await expect(runs.get("nothing")).resolves.toBeNull();
    await expect(runs.get("../")).resolves.toBeNull();
  });

  it.each(["../x", "a/b", "", ".."])("refuses to write under the id %j", async (id) => {
    const runs = new FileRunStore(root);
    const run = await runs.create(newRun);
    await expect(runs.save({ ...run, id })).rejects.toThrow("not a valid name");
    await expect(runs.writeCheckpoint(id, "locate", 1)).rejects.toThrow("not a valid name");
    await expect(runs.writeCheckpoint(run.id, id, 1)).rejects.toThrow("not a valid name");
  });

  it("leaves no temporary files behind", async () => {
    const runs = new FileRunStore(root);
    const { id } = await runs.create(newRun);
    await Promise.all([1, 2, 3].map((value) => runs.writeCheckpoint(id, "locate", value)));
    expect((await readdir(path.join(root, "runs", id))).sort()).toEqual(["locate.json", "run.json"]);
  });

  it("reads a checkpoint only when it fits the schema", async () => {
    const runs = new FileRunStore(root);
    const { id } = await runs.create(newRun);
    await runs.writeCheckpoint(id, "locate", { cues: 3 });
    await expect(runs.readCheckpoint(id, "locate", z.object({ cues: z.number() }))).resolves.toEqual({ cues: 3 });
    await expect(runs.readCheckpoint(id, "locate", z.object({ cues: z.string() }))).resolves.toBeNull();
    await expect(runs.readCheckpoint(id, "analyze", z.unknown())).resolves.toBeNull();
    await writeFile(path.join(root, "runs", id, "locate.json"), '{"cues":');
    await expect(runs.readCheckpoint(id, "locate", z.unknown())).resolves.toBeNull();
  });

  it("skips an event that was cut off, and keeps the ones written after it", async () => {
    const runs = new FileRunStore(root);
    const { id } = await runs.create(newRun);
    await expect(runs.events(id)).resolves.toEqual([]);
    const event = { type: "finished", at: "2026-01-01T00:00:00.000Z" } as const;
    await runs.appendEvent(id, event);
    await appendFile(path.join(root, "runs", id, "events.jsonl"), '\n{"type":"fin');
    await expect(runs.events(id)).resolves.toEqual([event]);
    await runs.appendEvent(id, event);
    await expect(runs.events(id)).resolves.toEqual([event, event]);
  });
});

describe("glossaries", () => {
  it("starts empty and keeps what was saved, readable by a person", async () => {
    const glossaries = new FileGlossaryStore(root);
    await expect(glossaries.load(glossary.imdb, glossary.title)).resolves.toEqual({
      ...glossary,
      characters: [],
      terms: [],
    });
    await glossaries.save(glossary);
    await expect(glossaries.load(glossary.imdb, "Another title")).resolves.toEqual(glossary);
    expect(await readFile(path.join(root, "glossaries", `${glossary.imdb}.json`), "utf8")).toContain('  "title"');
  });

  it("does not replace a glossary it cannot read", async () => {
    const glossaries = new FileGlossaryStore(root);
    await glossaries.save(glossary);
    await writeFile(path.join(root, "glossaries", `${glossary.imdb}.json`), "{ oops");
    await expect(glossaries.load(glossary.imdb, glossary.title)).rejects.toMatchObject({
      message: "The glossary file tt1000001.json is not valid. Correct it and resume.",
    });
  });
});

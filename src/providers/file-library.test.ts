import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { FileLibrary } from "./file-library";

const entry = { imdb: "tt1000001", season: 2, episode: 1, title: "Quiet Harbor", kitsuId: null, srt: "1\r\nשלום\n" };
const folder = () => path.join(root, "subtitles", entry.imdb);

let root: string;
let library: FileLibrary;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "targem-"));
  library = new FileLibrary(root);
});

it("is empty before the first translation", async () => {
  await expect(library.list()).resolves.toEqual([]);
  await expect(library.read(entry)).resolves.toBeNull();
});

it("keeps a file exactly, under a name a player understands", async () => {
  await library.save(entry);
  expect(await readdir(folder())).toEqual(["Quiet.Harbor.S02E01.he.srt"]);
  expect(await readFile(path.join(folder(), "Quiet.Harbor.S02E01.he.srt"), "utf8")).toBe(entry.srt);
  await expect(library.read(entry)).resolves.toBe(entry.srt);
  await expect(library.read({ ...entry, episode: 2 })).resolves.toBeNull();
});

it("lists what was saved, so a name survives the round trip", async () => {
  await library.save(entry);
  await library.save({ ...entry, imdb: "tt1000002", season: 1, episode: 120, title: "Tale S01E02: Part 2" });
  const list = await library.list();
  expect(list).toHaveLength(2);
  expect(list).toContainEqual({ imdb: "tt1000001", season: 2, episode: 1, title: "Quiet Harbor" });
  expect(list).toContainEqual({ imdb: "tt1000002", season: 1, episode: 120, title: "Tale S01E02 Part 2" });
});

it("ignores files it did not write", async () => {
  await library.save(entry);
  await writeFile(path.join(root, "subtitles", ".DS_Store"), "");
  await writeFile(path.join(folder(), "notes.txt"), "");
  await writeFile(path.join(folder(), "Quiet.Harbor.S02E02.he.srt.ab12.tmp"), "");
  await expect(library.list()).resolves.toHaveLength(1);
});

it("never leaves its folder", async () => {
  await expect(library.save({ ...entry, imdb: "../x" })).rejects.toThrow("not a valid name");
  await expect(library.read({ ...entry, imdb: "../x" })).resolves.toBeNull();
});

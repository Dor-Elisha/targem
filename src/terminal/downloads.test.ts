import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { clean } from "./clean";
import { Downloads, fileNameOf } from "./downloads";

const episodeOf = (title: string) => ({ title, target: { imdb: "tt1234567", season: 2, episode: 12 } });
const episode = episodeOf("Black Clover");

let root: string;
let folder: string;
let downloads: Downloads;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "targem-downloads-"));
  folder = path.join(root, "Downloads");
  downloads = new Downloads(folder);
});
afterEach(() => rm(root, { recursive: true }));

it.each([
  ["Black Clover", "Black Clover S02E12.he.srt"],
  ["Pokémon", "Pokémon S02E12.he.srt"],
  ["Re:Zero / Part 2?", "Re Zero Part 2 S02E12.he.srt"],
  ["../../etc", "etc S02E12.he.srt"],
  ["Lamp\u001b[2J\u202e", "Lamp S02E12.he.srt"],
  ["...", "Episode S02E12.he.srt"],
])("names the file of %j", (title, name) => {
  expect(fileNameOf(episodeOf(title))).toBe(name);
});

it.each([
  ["Your Name.", 2016, "Your Name 2016.he.srt"],
  ["Pokémon: Lamp", 1999, "Pokémon Lamp 1999.he.srt"],
  ["...", null, "Movie.he.srt"],
])("names the file of the movie %j from %j", (title, year, name) => {
  expect(fileNameOf({ title, target: { imdb: "tt1234567", kind: "movie", year } })).toBe(name);
});

it("creates the folder and returns the path", async () => {
  const file = await downloads.save(episode, "text", { inSeriesFolder: false });
  expect(file).toBe(path.join(folder, "Black Clover S02E12.he.srt"));
  expect(await readFile(file, "utf8")).toBe("text");
});

it.each(["..", "Black Clover", "CON", "Mr."])("keeps a season of %j in a folder inside Downloads", async (title) => {
  const file = await downloads.save(episodeOf(title), "text", { inSeriesFolder: true });
  const [series = "", name, ...rest] = path.relative(folder, file).split(path.sep);
  expect(rest).toEqual([]);
  expect(series).not.toMatch(/^(\.*|con)$|[. ]$/i);
  expect(name).toBe(fileNameOf(episodeOf(title)));
  expect(downloads.folderOf(title)).toBe(path.join(folder, series));
});

it("never replaces a file, and does not repeat an equal one", async () => {
  const save = (text: string) => downloads.save(episode, text, { inSeriesFolder: false });
  await save("first");
  await save("first");
  expect(path.basename(await save("second"))).toBe("Black Clover S02E12 (2).he.srt");
  await save("second");
  expect((await readdir(folder)).sort()).toEqual(["Black Clover S02E12 (2).he.srt", "Black Clover S02E12.he.srt"]);
  expect(await readFile(path.join(folder, "Black Clover S02E12.he.srt"), "utf8")).toBe("first");
});

it("removes what could disturb the screen", () => {
  expect(clean("\u001b[2JLamp\u202e\n of  Orr\u0007")).toBe("Lamp of Orr");
});

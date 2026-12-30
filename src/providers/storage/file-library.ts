import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { isSameEpisode } from "@/engine/episode";
import type { Library, LibraryEntry } from "@/engine/ports";
import type { EpisodeRef } from "@/engine/types";
import { subtitleFileName } from "@/lib/subtitles";
import { isMissing, replaceFile } from "./files";
import { safe, SAFE_NAME } from "./stored-json";

const FILE_NAME = /^(.+)\.S(\d+)E(\d+)\.he\.srt$/;

type StoredEntry = LibraryEntry & { file: string };

async function namesIn(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/** Keeps finished subtitles as plain files, in a folder for each series. The file names are the only index. */
export class FileLibrary implements Library {
  private readonly folder: string;

  constructor(root: string) {
    this.folder = path.join(root, "subtitles");
  }

  async list(): Promise<LibraryEntry[]> {
    return (await this.entries()).map(({ imdb, season, episode, title }) => ({ imdb, season, episode, title }));
  }

  async save(entry: Parameters<Library["save"]>[0]): Promise<void> {
    await replaceFile(path.join(this.folder, safe(entry.imdb), subtitleFileName(entry)), entry.srt);
  }

  async read(ref: EpisodeRef): Promise<string | null> {
    const entry = (await this.entries()).find((stored) => isSameEpisode(stored, ref));
    return entry ? readFile(entry.file, "utf8") : null;
  }

  private async entries(): Promise<StoredEntry[]> {
    const series = (await namesIn(this.folder)).filter((name) => SAFE_NAME.test(name));
    const lists = await Promise.all(series.map((imdb) => this.entriesOf(imdb)));
    return lists.flat();
  }

  private async entriesOf(imdb: string): Promise<StoredEntry[]> {
    const folder = path.join(this.folder, imdb);
    return (await namesIn(folder)).flatMap((name) => {
      const [, title, season, episode] = FILE_NAME.exec(name) ?? [];
      if (!title) return [];
      const file = path.join(folder, name);
      return [{ imdb, season: Number(season), episode: Number(episode), title: title.replaceAll(".", " "), file }];
    });
  }
}

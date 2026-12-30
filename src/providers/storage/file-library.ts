import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Library, LibraryEntry } from "@/engine/ports";
import type { VideoRef } from "@/engine/types";
import { isSameVideo } from "@/engine/video";
import { subtitleFileName } from "@/lib/subtitles";
import { isMissing, replaceFile } from "./files";
import { safe, SAFE_NAME } from "./stored-json";

const EPISODE_FILE = /^(.+)\.S(\d+)E(\d+)\.he\.srt$/;
const MOVIE_FILE = /^(.+?)(?: (\d{4}))?\.he\.srt$/;

type StoredFile = { entry: LibraryEntry; file: string };

/** What a file holds, told by its name. Null when Targem did not write it. */
function readName(imdb: string, name: string): LibraryEntry | null {
  const [, series, season, episode] = EPISODE_FILE.exec(name) ?? [];
  if (series) return { imdb, season: Number(season), episode: Number(episode), title: series.replaceAll(".", " ") };
  const [, movie, year] = MOVIE_FILE.exec(name) ?? [];
  return movie ? { imdb, kind: "movie", year: year ? Number(year) : null, title: movie } : null;
}

async function namesIn(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/** Keeps finished subtitles as plain files, in a folder for each series or movie. The file names are the only index. */
export class FileLibrary implements Library {
  private readonly folder: string;

  constructor(root: string) {
    this.folder = path.join(root, "subtitles");
  }

  async list(): Promise<LibraryEntry[]> {
    return (await this.files()).map(({ entry }) => entry);
  }

  async save(entry: Parameters<Library["save"]>[0]): Promise<void> {
    await replaceFile(path.join(this.folder, safe(entry.imdb), subtitleFileName(entry)), entry.srt);
  }

  async read(ref: VideoRef): Promise<string | null> {
    const stored = (await this.files()).find(({ entry }) => isSameVideo(entry, ref));
    return stored ? readFile(stored.file, "utf8") : null;
  }

  private async files(): Promise<StoredFile[]> {
    const ids = (await namesIn(this.folder)).filter((name) => SAFE_NAME.test(name));
    const lists = await Promise.all(ids.map((imdb) => this.filesOf(imdb)));
    return lists.flat();
  }

  private async filesOf(imdb: string): Promise<StoredFile[]> {
    const folder = path.join(this.folder, imdb);
    return (await namesIn(folder)).flatMap((name) => {
      const entry = readName(imdb, name);
      return entry ? [{ entry, file: path.join(folder, name) }] : [];
    });
  }
}

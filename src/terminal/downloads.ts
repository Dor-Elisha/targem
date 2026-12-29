import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { episodeName, type Episode } from "@/engine/episode";
import { clean } from "./clean";

const MAX_LENGTH = 100;
/** Names that Windows keeps for devices. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** A name that every system accepts and that cannot lead to another folder. */
function safeName(title: string): string {
  const words = clean(title.replace(/[<>:"/\\|?*]/g, " ")).replace(/(^|\s)\.+(?=\s|$)/g, " ");
  const name = clean([...words].slice(0, MAX_LENGTH).join("")).replace(/^[. ]+|[. ]+$/g, "");
  return name || "Episode";
}

/** For example "Black Clover S02E12.he.srt". Players match it to the video by season and episode. */
export const fileNameOf = (episode: Episode): string =>
  `${episodeName({ ...episode, title: safeName(episode.title) })}.he.srt`;

/** Puts finished subtitles where a person looks for them. */
export class Downloads {
  constructor(private readonly folder = path.join(homedir(), "Downloads")) {}

  /** Where the episodes of a season go. */
  folderOf(title: string): string {
    const name = safeName(title);
    return path.join(this.folder, RESERVED.test(name) ? `${name}_` : name);
  }

  /** Returns the path of the file. A file that is already there is never replaced. */
  async save(episode: Episode, srt: string, { inSeriesFolder }: { inSeriesFolder: boolean }): Promise<string> {
    const folder = inSeriesFolder ? this.folderOf(episode.title) : this.folder;
    await mkdir(folder, { recursive: true });
    const name = fileNameOf(episode);
    for (let copy = 1; ; copy++) {
      const file = path.join(folder, copy === 1 ? name : name.replace(/\.he\.srt$/, ` (${copy}).he.srt`));
      try {
        await writeFile(file, srt, { flag: "wx" });
        return file;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        if ((await readFile(file, "utf8").catch(() => null)) === srt) return file;
      }
    }
  }
}

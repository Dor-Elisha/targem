import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { episodeRefSchema, type EpisodeRef } from "@/engine/types";
import { isSameEpisode } from "@/engine/episode";
import { groupSeasons } from "@/lib/series";
import { isMissing, replaceFile } from "@/providers/files";
import { parseJson } from "@/providers/stored-json";
import type { Tools } from "./tools";

const position = episodeRefSchema.pick({ season: true, episode: true });

const goalSchema = z.object({
  imdb: z.string(),
  title: z.string(),
  /** Null for every season, and then the episode is null as well. */
  season: z.number().int().nullable(),
  episode: z.number().int().nullable(),
  /** Translate also what is ready. */
  again: z.boolean(),
  /** The episode that is being worked on. */
  current: position.nullable(),
  /** `file` is null when it could not be put in Downloads. */
  saved: z.array(position.extend({ file: z.string().nullable(), unsure: z.array(z.string()) })),
  skipped: z.array(position.extend({ reason: z.string() })),
  skippedInARow: z.number().int(),
});
export type Goal = z.infer<typeof goalSchema>;
export type Position = z.infer<typeof position>;

export const nameOf = ({ season, episode }: Position): string =>
  `S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`;
const isAt = (a: Position) => (b: Position) => a.season === b.season && a.episode === b.episode;

/** What the person asked for. It outlives the conversation, so that "continue" is enough to go on. */
export class GoalStore {
  private readonly file: string;

  constructor(root: string) {
    this.file = path.join(root, "agent", "goal.json");
  }

  async load(): Promise<Goal | null> {
    try {
      return goalSchema.safeParse(parseJson(await readFile(this.file, "utf8"))).data ?? null;
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  save = (goal: Goal): Promise<void> => replaceFile(this.file, `${JSON.stringify(goal, null, 2)}\n`);
  clear = (): Promise<void> => rm(this.file, { force: true });
}

export type GoalState = {
  all: EpisodeRef[];
  /** Has a finished file, also when the website or the terminal made it. */
  ready: EpisodeRef[];
  left: EpisodeRef[];
};

/** Compares the goal with what is there now. Episodes that were not shown yet do not count. */
export async function readState(goal: Goal, { source, library, now }: Tools): Promise<GoalState> {
  const { imdb } = goal;
  const [episodes, entries] = await Promise.all([source.listAllEpisodes(imdb), library.list()]);
  const all = groupSeasons(episodes, { imdb, finished: [], now: now() })
    .flatMap(({ season, episodes }) => episodes.map(({ episode }) => ({ imdb, season, episode })))
    .filter(({ season, episode }) => (goal.season ?? season) === season && (goal.episode ?? episode) === episode);
  const isReady = (ref: EpisodeRef) =>
    goal.again ? goal.saved.some(isAt(ref)) : entries.some((entry) => isSameEpisode(entry, ref));
  const ready = all.filter(isReady);
  return { all, ready, left: all.filter((ref) => !ready.includes(ref) && !goal.skipped.some(isAt(ref))) };
}

/** Everything the person should hear at the end. */
export function summarize({ title, saved, skipped }: Goal, { ready }: GoalState): string {
  const files = saved.flatMap(({ file }) => (file ? [file] : []));
  const where = files.length === 1 ? files[0] : files[0] && path.dirname(files[0]);
  const kept = saved.filter(({ file }) => file === null).length;
  const unsure = saved.flatMap((entry) => entry.unsure.map((line) => `  ${nameOf(entry)} ${line}`));
  return [
    `${title}: ${ready.length === 1 ? "1 episode is" : `${ready.length} episodes are`} saved.`,
    ...(where ? [`Where: ${where}`] : []),
    ...(kept > 0 ? [`${kept} could not be put in Downloads, and are only in data/subtitles.`] : []),
    ...(skipped.length > 0 ? ["Not translated:", ...skipped.map((entry) => `  ${nameOf(entry)}: ${entry.reason}`)] : []),
    ...(unsure.length > 0 ? ["Lines that are not certain:", ...unsure] : []),
  ].join("\n");
}

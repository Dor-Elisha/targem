import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { isSameEpisode } from "@/engine/episode";
import { episodeRefSchema, type EpisodeRef } from "@/engine/types";
import { groupSeasons } from "@/lib/series";
import { isMissing, replaceFile } from "@/providers/storage/files";
import { parseJson } from "@/providers/storage/stored-json";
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
  saved: z.array(
    position.extend({
      /** False while saving. What is needed later is written first, in case it breaks off. */
      isComplete: z.boolean(),
      /** Null when it could not be put in Downloads. */
      file: z.string().nullable(),
      /** The same file beside the work. Null when the website or the terminal made it. */
      kept: z.string().nullable(),
      unsure: z.array(z.string()),
    }),
  ),
  skipped: z.array(position.extend({ reason: z.string() })),
  skippedInARow: z.number().int(),
});
const storeSchema = z.object({
  /** The first is the one that is worked on. The others wait until it is finished. */
  goals: z.array(goalSchema),
  /** The last summary, in case the conversation ended before the person saw it. */
  last: z.string().nullable(),
});
export type Goal = z.infer<typeof goalSchema>;
export type Position = z.infer<typeof position>;

export const nameOf = ({ season, episode }: Position): string =>
  `S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`;
const isAt = (a: Position) => (b: Position) => a.season === b.season && a.episode === b.episode;

const isSameWish = (a: Goal) => (b: Goal) => a.imdb === b.imdb && a.season === b.season && a.episode === b.episode;

/** For example "Black Clover, season 2". */
export function describeWish({ title, season, episode }: Goal): string {
  if (season === null) return `${title}, the whole series`;
  return episode === null ? `${title}, season ${season}` : `${title} ${nameOf({ season, episode })}`;
}

/** What the person asked for. It outlives the conversation, so that "continue" is enough to go on. */
export class GoalStore {
  private readonly file: string;

  constructor(root: string) {
    this.file = path.join(root, "agent", "goal.json");
  }

  async read(): Promise<z.infer<typeof storeSchema>> {
    const empty = { goals: [], last: null };
    try {
      return storeSchema.safeParse(parseJson(await readFile(this.file, "utf8"))).data ?? empty;
    } catch (error) {
      if (isMissing(error)) return empty;
      throw error;
    }
  }

  load = async (): Promise<Goal | null> => (await this.read()).goals[0] ?? null;

  /** What was wished before, when it is the same wish. */
  find = async (goal: Goal): Promise<Goal | null> => (await this.read()).goals.find(isSameWish(goal)) ?? null;

  /** Makes this the goal that is worked on. */
  async save(goal: Goal): Promise<void> {
    const { goals, last } = await this.read();
    const others = goals.filter((other) => !isSameWish(goal)(other));
    await this.write({ goals: [goal, ...others], last });
  }

  /** Takes the first goal away, and returns the one that is next. */
  async close(summary: string | null): Promise<Goal | null> {
    const { goals, last } = await this.read();
    await this.write({ goals: goals.slice(1), last: summary ?? last });
    return goals[1] ?? null;
  }

  private write = (store: z.infer<typeof storeSchema>): Promise<void> =>
    replaceFile(this.file, `${JSON.stringify(store, null, 2)}\n`);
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
    goal.again ? goal.saved.some((entry) => entry.isComplete && isAt(ref)(entry)) : entries.some((entry) => isSameEpisode(entry, ref));
  const ready = all.filter(isReady);
  return { all, ready, left: all.filter((ref) => !ready.includes(ref) && !goal.skipped.some(isAt(ref))) };
}

/** Everything the person should hear at the end. */
export function summarize({ title, saved, skipped }: Goal, { ready }: GoalState): string {
  const done = saved.filter((entry) => ready.some(isAt(entry)));
  const files = done.flatMap(({ file }) => (file ? [file] : []));
  const where = files.length === 1 ? files[0] : files[0] && path.dirname(files[0]);
  const kept = done.flatMap((entry) => (entry.file === null && entry.kept ? [`  ${entry.kept}`] : []));
  const unsure = done.flatMap((entry) => entry.unsure.map((line) => `  ${nameOf(entry)} ${line}`));
  return [
    `${title}: ${ready.length === 1 ? "1 episode is" : `${ready.length} episodes are`} saved.`,
    ...(where ? [`Where: ${where}`] : []),
    ...(kept.length > 0 ? ["These could not be put in Downloads, and are kept here:", ...kept] : []),
    ...(skipped.length > 0 ? ["Not translated:", ...skipped.map((entry) => `  ${nameOf(entry)}: ${entry.reason}`)] : []),
    ...(unsure.length > 0 ? ["Lines that are not certain:", ...unsure] : []),
  ].join("\n");
}

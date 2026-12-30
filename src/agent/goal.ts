import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { episodeRefSchema, movieRefSchema, type VideoRef } from "@/engine/types";
import { isMovie, isSameVideo, videoName } from "@/engine/video";
import { groupSeasons } from "@/lib/series";
import { isMissing, replaceFile } from "@/providers/storage/files";
import { parseJson } from "@/providers/storage/stored-json";
import type { Tools } from "./tools";

/** Where something is inside the goal. A movie has only itself. */
const position = z.union([episodeRefSchema.pick({ season: true, episode: true }), movieRefSchema.pick({ kind: true })]);
const withPosition = <T extends z.ZodRawShape>(shape: T) => z.intersection(position, z.object(shape));

const goalSchema = z.object({
  imdb: z.string(),
  title: z.string(),
  /** Null for a series. */
  movie: movieRefSchema.pick({ year: true }).nullable().default(null),
  /** Null for a movie, and for every season, and then the episode is null as well. */
  season: z.number().int().nullable(),
  episode: z.number().int().nullable(),
  /** Translate also what is ready. */
  again: z.boolean(),
  /** What is being worked on. */
  current: position.nullable(),
  saved: z.array(
    withPosition({
      /** False while saving. What is needed later is written first, in case it breaks off. */
      isComplete: z.boolean(),
      /** Null when it could not be put in Downloads. */
      file: z.string().nullable(),
      /** The same file beside the work. Null when the website or the terminal made it. */
      kept: z.string().nullable(),
      unsure: z.array(z.string()),
    }),
  ),
  skipped: z.array(withPosition({ reason: z.string() })),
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

/** For example "S01E02". A movie has no number, so it is "The movie", which can start a sentence. */
export const nameOf = (at: Position): string =>
  "kind" in at ? "The movie" : `S${String(at.season).padStart(2, "0")}E${String(at.episode).padStart(2, "0")}`;
export const positionOf = (ref: VideoRef): Position =>
  isMovie(ref) ? { kind: ref.kind } : { season: ref.season, episode: ref.episode };
const isAt = (a: Position) => (b: Position) => nameOf(a) === nameOf(b);

/** What a position of the goal stands for. */
export const refIn = ({ imdb, movie }: Goal, at: Position): VideoRef =>
  "kind" in at ? { imdb, kind: at.kind, year: movie?.year ?? null } : { imdb, ...at };
export const kindOf = ({ movie }: Goal): "movie" | "episode" => (movie ? "movie" : "episode");

const isSameWish = (a: Goal) => (b: Goal) => a.imdb === b.imdb && kindOf(a) === kindOf(b) && a.season === b.season && a.episode === b.episode;

const movieName = ({ imdb, title, movie }: Goal) => videoName({ title, target: { imdb, kind: "movie", year: movie?.year ?? null } });

/** For example "Black Clover, season 2" or "Your Name (2016)". */
export function describeWish(goal: Goal): string {
  const { title, season, episode, movie } = goal;
  if (movie) return movieName(goal);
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
  all: VideoRef[];
  /** Has a finished file, also when the website or the terminal made it. */
  ready: VideoRef[];
  left: VideoRef[];
};

/** Everything the goal asks for. Episodes that were not shown yet do not count. */
async function listAll(goal: Goal, { source, now }: Tools): Promise<VideoRef[]> {
  const { imdb } = goal;
  if (goal.movie) return [refIn(goal, { kind: "movie" })];
  return groupSeasons(await source.listAllEpisodes(imdb), { imdb, finished: [], now: now() })
    .flatMap(({ season, episodes }) => episodes.map(({ episode }) => ({ imdb, season, episode })))
    .filter(({ season, episode }) => (goal.season ?? season) === season && (goal.episode ?? episode) === episode);
}

/** Compares the goal with what is there now. */
export async function readState(goal: Goal, tools: Tools): Promise<GoalState> {
  const [all, entries] = await Promise.all([listAll(goal, tools), tools.library.list()]);
  const isReady = (ref: VideoRef) =>
    goal.again ? goal.saved.some((entry) => entry.isComplete && isAt(positionOf(ref))(entry)) : entries.some((entry) => isSameVideo(entry, ref));
  const ready = all.filter(isReady);
  return { all, ready, left: all.filter((ref) => !ready.includes(ref) && !goal.skipped.some(isAt(positionOf(ref)))) };
}

/** Everything the person should hear at the end. */
export function summarize(goal: Goal, { ready }: GoalState): string {
  const { title, saved, skipped, movie } = goal;
  const done = saved.filter((entry) => ready.map(positionOf).some(isAt(entry)));
  const files = done.flatMap(({ file }) => (file ? [file] : []));
  const where = files.length === 1 ? files[0] : files[0] && path.dirname(files[0]);
  const kept = done.flatMap((entry) => (entry.file === null && entry.kept ? [`  ${entry.kept}`] : []));
  const unsure = done.flatMap((entry) => entry.unsure.map((line) => (movie ? `  ${line}` : `  ${nameOf(entry)} ${line}`)));
  const result = movie
    ? `${movieName(goal)} ${ready.length === 1 ? "is saved" : "was not translated"}.`
    : `${title}: ${ready.length === 1 ? "1 episode is" : `${ready.length} episodes are`} saved.`;
  const reasons = skipped.map((entry) => (movie ? `  ${entry.reason}` : `  ${nameOf(entry)}: ${entry.reason}`));
  return [
    result,
    ...(where ? [`Where: ${where}`] : []),
    ...(kept.length > 0 ? ["These could not be put in Downloads, and are kept here:", ...kept] : []),
    ...(skipped.length > 0 ? [movie ? "Why:" : "Not translated:", ...reasons] : []),
    ...(unsure.length > 0 ? ["Lines that are not certain:", ...unsure] : []),
  ].join("\n");
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs, type ParseArgsConfig } from "node:util";
import type { Episode } from "@/engine/episode";
import { isSameEpisode } from "@/engine/episode";
import { mergeGlossary } from "@/engine/glossary";
import type { EpisodeRef } from "@/engine/types";
import { groupSeasons, MIN_QUERY_LENGTH } from "@/lib/series";
import { clean } from "@/terminal/clean";
import { fileNameOf } from "@/terminal/downloads";
import { chooseFile, describeFiles } from "./find";
import { describeWish, GoalStore, nameOf, readState, summarize, type Goal, type GoalState, type Position } from "./goal";
import { asData, count, Explained, type Command, type Tools } from "./tools";
import { checkHebrew, describeSource, MAX_LINES_AT_ONCE, missingLines, readPart, WorkFolder } from "./work";

const MAX_SKIPS_IN_A_ROW = 3;
const MAX_TITLE_LENGTH = 80;
const NO_GOAL = "Nothing was asked for yet. Set a goal first";

const next = ({ command }: Tools, text: string) => `Next: ${command} ${text}`;

function toNumber(value: string | undefined, name: string): number {
  if (!value || !/^\d{1,4}$/.test(value) || Number(value) < 1) throw new Explained(`The ${name} has to be a number.`);
  return Number(value);
}

function toImdb(value: string | undefined): string {
  if (!value || !/^tt\d{5,10}$/.test(value)) throw new Explained("The id of a series looks like tt1234567. The search command finds it.");
  return value;
}

/** Splits options from the rest, and explains itself when one is not known. */
function read<T extends NonNullable<ParseArgsConfig["options"]>>(args: string[], options: T, usage: string) {
  try {
    return parseArgs({ args, options, allowPositionals: true });
  } catch {
    throw new Explained(`Use it like this: ${usage}`);
  }
}

async function requireGoal(tools: Tools): Promise<Goal> {
  const goal = await new GoalStore(tools.root).load();
  if (!goal) throw new Explained(`${NO_GOAL}: ${tools.command} ${commands.goal?.usage}`);
  return goal;
}

/** The episode that was started, with its source. */
async function requireWork(tools: Tools) {
  const goal = await requireGoal(tools);
  const work = goal.current && new WorkFolder(tools.root, { imdb: goal.imdb, ...goal.current });
  const files = await work?.source();
  if (!work || !files) throw new Explained(`No episode is started. ${next(tools, "next")}`);
  return { goal, work, files };
}

async function describeGlossary({ glossaries }: Tools, { imdb, title }: Goal): Promise<string> {
  const { characters, terms } = await glossaries.load(imdb, title);
  if (characters.length + terms.length === 0) return "The series has no list of names yet.";
  const names = [
    ...characters.map(({ source, hebrew, gender, notes }) => clean(`${source} = ${hebrew} (${gender}) ${notes}`)),
    ...terms.map(({ source, hebrew }) => clean(`${source} = ${hebrew}`)),
  ];
  return `Names and terms of the series follow. Their spelling is final.\n${asData(names.join("\n"))}`;
}

async function describeWork(tools: Tools, goal: Goal, work: WorkFolder): Promise<string | null> {
  const files = await work.source();
  if (!files) return null;
  let progress: string;
  try {
    const hebrew = await work.hebrew();
    const missing = missingLines(files, hebrew);
    const written = hebrew.length > 0 ? `${count(hebrew.length, "line")} are written in the hebrew folder. Read them too, and correct them where needed.\n` : "";
    progress = missing ? `${written}Missing: ${missing}` : `All lines are written in the hebrew folder. Read them, and correct what is needed. ${next(tools, "check")}`;
  } catch (error) {
    if (!(error instanceof Explained)) throw error;
    progress = error.message;
  }
  return [
    `Folder: ${work.path}`,
    describeSource(files),
    progress,
    await describeGlossary(tools, goal),
    `Read everything before you translate: ${tools.command} read 1 ${Math.min(files.base.length, MAX_LINES_AT_ONCE)}`,
    `Write the Hebrew into ${path.join(work.path, "hebrew")}, for example 001.txt with lines like: #12 first line | second line`,
    "Also in that folder, when needed: names.json for new names, unsure.txt with lines like: #12 what is not clear",
    `Then: ${tools.command} check, and ${tools.command} save`,
  ].join("\n");
}

/** Puts a file where the person looks for it. Null when that folder is closed to us. */
async function putInDownloads({ downloads }: Tools, goal: Goal, episode: Episode, srt: string): Promise<string | null> {
  try {
    return await downloads.save(episode, srt, { inSeriesFolder: goal.episode === null });
  } catch {
    return null;
  }
}

const describeConflicts = (conflicts: string[]) => conflicts.map((conflict) => `Name ${clean(conflict)}`);

/** What a crash would lose is written first, so that `next` can go on from every point. */
async function save(args: string[], tools: Tools): Promise<string> {
  read(args, {}, "save");
  const { goal, work, files } = await requireWork(tools);
  const { library, glossaries } = tools;
  const { ref } = work;
  const { srt, remarks, report } = checkHebrew(files, await work.hebrew());
  if (srt === null) throw new Explained(report);
  const names = await work.names();
  const unsure = await work.unsure(files);

  const episode: Episode = { title: goal.title, target: ref };
  const kept = await work.keep(fileNameOf(episode), srt);
  const { glossary, added, conflicts } = mergeGlossary(await glossaries.load(ref.imdb, goal.title), names);
  if (added.length > 0) await glossaries.save(glossary);
  const goals = new GoalStore(tools.root);
  const others = goal.saved.filter((entry) => nameOf(entry) !== nameOf(ref));
  const entry = { season: ref.season, episode: ref.episode, isComplete: false, file: null, kept, unsure };
  await goals.save({ ...goal, saved: [...others, entry] });

  const known = (await library.list()).find((stored) => isSameEpisode(stored, ref));
  const wasMade = known !== undefined && !goal.again && (await library.read(ref)) !== srt;
  if (!wasMade) {
    // The name of a file comes from the title, so an episode that is replaced keeps the title it has.
    await library.save({ ...ref, title: known?.title ?? goal.title, srt, kitsuId: null });
    if ((await library.read(ref)) !== srt) throw new Explained("The saved file differs from the translation. Save again.");
  }
  const file = await putInDownloads(tools, goal, episode, srt);
  await goals.save({ ...goal, current: null, skippedInARow: 0, saved: [...others, { ...entry, isComplete: true, file }] });

  return [
    `${nameOf(ref)} is saved: ${count(files.base.length, "line")}, ${unsure.length} not certain.`,
    file ? `File: ${file}` : `It could not be put in Downloads, perhaps because writing there is not allowed. It is kept here: ${kept}`,
    ...(wasMade ? ["The website or the terminal finished this episode meanwhile, and its file stays in data/subtitles."] : []),
    ...(remarks > 0 ? [`The check has ${count(remarks, "remark")} that you left as they are.`] : []),
    ...describeConflicts(conflicts),
    `Tell the person in one short line. ${next(tools, "next")}`,
  ].join("\n");
}

/** The finished file of an episode. The one that the agent made comes first. */
async function finishedFile({ library }: Tools, ref: EpisodeRef, kept: string | null): Promise<string | null> {
  const own = kept === null ? null : await readFile(kept, "utf8").catch(() => null);
  return own ?? library.read(ref);
}

/** Brings every file of the goal to Downloads, also those that were ready before or could not be put there. */
async function finish(tools: Tools, goal: Goal, state: GoalState): Promise<string> {
  const saved: Goal["saved"] = [];
  for (const ref of state.ready) {
    const { season, episode } = ref;
    const entry = goal.saved.find((other) => nameOf(other) === nameOf(ref)) ?? { season, episode, isComplete: true, file: null, kept: null, unsure: [] };
    const srt = entry.file === null ? await finishedFile(tools, ref, entry.kept) : null;
    saved.push(srt === null ? entry : { ...entry, file: await putInDownloads(tools, goal, { title: goal.title, target: ref }, srt) });
  }
  const summary = summarize({ ...goal, saved }, state);
  const earlier = await new GoalStore(tools.root).close(summary);
  return [
    "Finished. Tell the person:",
    summary,
    ...(earlier
      ? [`An earlier wish is still open: ${describeWish(earlier)}. Ask whether to go on with it: ${tools.command} next, or ${tools.command} forget`]
      : []),
  ].join("\n");
}

async function goNext(args: string[], tools: Tools): Promise<string> {
  read(args, {}, "next");
  const goals = new GoalStore(tools.root);
  const { goals: [goal], last } = await goals.read();
  if (!goal) {
    const start = `${NO_GOAL}: ${tools.command} ${commands.goal?.usage}`;
    return last === null ? start : `${start}\nThe last result, in case the person did not see it:\n${last}`;
  }
  const state = await readState(goal, tools);
  const { all, left } = state;
  const isCurrent = (ref: EpisodeRef) => goal.current !== null && nameOf(goal.current) === nameOf(ref);
  const ref = left.find(isCurrent) ?? left[0];
  if (!ref) return finish(tools, goal, state);
  if (goal.skippedInARow >= MAX_SKIPS_IN_A_ROW) {
    await goals.save({ ...goal, skippedInARow: 0 });
    return [
      `Stopped after ${MAX_SKIPS_IN_A_ROW} episodes in a row that could not be translated. ${left.length} are left.`,
      summarize(goal, state),
      `Tell the person, and go on only if they ask for it: ${tools.command} next`,
    ].join("\n");
  }

  const place = `(${all.findIndex((other) => nameOf(other) === nameOf(ref)) + 1} of ${all.length})`;
  const { season, episode } = ref;
  const started = await describeWork(tools, goal, new WorkFolder(tools.root, ref));
  if (started) {
    await goals.save({ ...goal, current: { season, episode } });
    return `Continue ${nameOf(ref)} ${place} of ${goal.title}.\n${started}`;
  }
  return `Translate ${nameOf(ref)} ${place} of ${goal.title}.\n${next(tools, `files ${season} ${episode}`)}`;
}

const POSITION = { at: { type: "string" } } as const;

/** Where the subtitle library keeps an episode, which can differ from the catalog. */
function positionOf(at: string | undefined, target: EpisodeRef): EpisodeRef {
  if (at === undefined) return target;
  const [season, episode, more] = at.split(":");
  if (more !== undefined) throw new Explained("Write the position as season:episode, for example 1:63.");
  return { imdb: target.imdb, season: toNumber(season, "season"), episode: toNumber(episode, "episode") };
}

async function targetIn(goal: Goal, tools: Tools, [season, episode]: string[]): Promise<EpisodeRef> {
  const position: Position = { season: toNumber(season, "season"), episode: toNumber(episode, "episode") };
  const { all } = await readState(goal, tools);
  const ref = all.find((other) => nameOf(other) === nameOf(position));
  if (!ref) throw new Explained(`${nameOf(position)} is not part of the goal. ${next(tools, "next")}`);
  return ref;
}

/** In the order in which they are used. */
export const commands: Record<string, Command> = {
  search: {
    usage: "search <name>",
    async run(args, { source }) {
      const query = args.join(" ").trim();
      if (query.length < MIN_QUERY_LENGTH) throw new Explained("Write the name of a series, in English letters.");
      const found = await source.suggestSeries(query);
      if (found.length === 0) return "No series has that name. Try the English name, or a shorter part of it.";
      return asData(found.map(({ imdb, name, year }) => clean(`${imdb} · ${name}${year ? ` (${year})` : ""}`)).join("\n"));
    },
  },
  episodes: {
    usage: "episodes <id of the series> [season]",
    async run([id, season], { source, library, root, now }) {
      const imdb = toImdb(id);
      const [all, finished] = await Promise.all([source.listAllEpisodes(imdb), library.list()]);
      const seasons = groupSeasons(all, { imdb, finished, now: now() });
      if (season === undefined) {
        const lines = seasons.map((group) => {
          const ready = group.episodes.filter(({ blockedBy }) => blockedBy).length;
          return `Season ${group.season}: ${count(group.episodes.length, "episode")}, ${ready} ready`;
        });
        return lines.join("\n") || "The catalog lists no episodes of this series.";
      }
      const number = toNumber(season, "season");
      const episodes = seasons.find((group) => group.season === number)?.episodes ?? [];
      if (episodes.length === 0) return "The catalog lists no episodes for that season.";
      const lines = episodes.map(async ({ episode, name, blockedBy }) => {
        const isStarted = (await new WorkFolder(root, { imdb, season: number, episode }).source()) !== null;
        return `${episode} · ${clean(name)} · ${blockedBy ? "ready" : isStarted ? "started" : "to do"}`;
      });
      return asData((await Promise.all(lines)).join("\n"));
    },
  },
  goal: {
    usage: "goal <id of the series> [season] [episode] [--again]",
    async run(args, tools) {
      const { values, positionals } = read(args, { again: { type: "boolean" } }, this.usage);
      const [id, season, episode, more] = positionals;
      const imdb = toImdb(id);
      if (more !== undefined) throw new Explained(`Use it like this: ${this.usage}`);
      const again = values.again ?? false;
      const wish: Goal = {
        imdb,
        title: "",
        season: season === undefined ? null : toNumber(season, "season"),
        episode: episode === undefined ? null : toNumber(episode, "episode"),
        again,
        current: null,
        saved: [],
        skipped: [],
        skippedInARow: 0,
      };
      if ((await readState(wish, tools)).all.length === 0) throw new Explained("The catalog has no episodes there that were already shown.");
      const title = clean((await tools.source.seriesName(imdb)) ?? "").replace(/[<>]/g, "").slice(0, MAX_TITLE_LENGTH);
      let goal = { ...wish, title: title || imdb };

      // The same wish again goes on from where it was. When all of it was done, it starts over.
      const goals = new GoalStore(tools.root);
      const before = await goals.find(goal);
      if (before?.again === again) {
        const same = { ...goal, current: before.current, saved: before.saved };
        if (!again || (await readState(same, tools)).left.length > 0) goal = same;
      }
      const { ready, left } = await readState(goal, tools);
      await goals.save(goal);
      const waiting = (await goals.read()).goals.slice(1).map(describeWish);
      return [
        `${goal.title}: ${count(left.length, "episode")} to translate, ${ready.length} ready.`,
        ...(waiting.length > 0 ? [`Waiting until this is finished: ${waiting.join("; ")}`] : []),
        `${left.length > 1 ? "If the person has not agreed to this yet, ask once, with the number of episodes. " : ""}${next(tools, "next")}`,
      ].join("\n");
    },
  },
  next: { usage: "next", run: goNext },
  forget: {
    usage: "forget",
    async run(args, tools) {
      read(args, {}, this.usage);
      const goal = await requireGoal(tools);
      const waiting = await new GoalStore(tools.root).close(null);
      return [
        `No longer a goal: ${describeWish(goal)}. Everything that was translated stays.`,
        ...(waiting ? [`Still open: ${describeWish(waiting)}`] : []),
      ].join("\n");
    },
  },
  files: {
    usage: "files <season> <episode> [--at <season>:<episode>]",
    async run(args, tools) {
      const { values, positionals } = read(args, POSITION, this.usage);
      const goal = await requireGoal(tools);
      const target = await targetIn(goal, tools, positionals);
      const { season, episode } = target;
      return [
        await describeFiles(tools.source, positionOf(values.at, target)),
        `When a file fits: ${tools.command} start ${season} ${episode} --file <id>${values.at ? ` --at ${clean(values.at)}` : ""}`,
        `When the library counts episodes differently: ${tools.command} files ${season} ${episode} --at <season>:<episode>`,
        `When nothing fits: ${tools.command} skip ${season} ${episode} "<reason>"`,
      ].join("\n\n");
    },
  },
  start: {
    usage: "start <season> <episode> --file <id> [--at <season>:<episode>] [--english-is-wrong] [--replace]",
    async run(args, tools) {
      const options = { ...POSITION, file: { type: "string" }, "english-is-wrong": { type: "boolean" }, replace: { type: "boolean" } } as const;
      const { values, positionals } = read(args, options, this.usage);
      if (!values.file) throw new Explained(`Use it like this: ${this.usage}`);
      const goal = await requireGoal(tools);
      const target = await targetIn(goal, tools, positionals);
      const { ready } = await readState(goal, tools);
      if (ready.some((ref) => isSameEpisode(ref, target))) {
        throw new Explained(`${nameOf(target)} is ready. To translate it again, set the goal with --again.`);
      }
      const work = new WorkFolder(tools.root, target);
      const before = await work.source();
      if (!before || values.replace || before.located.fileId !== values.file) {
        const files = await chooseFile(tools.source, { title: goal.title, target }, {
          fileId: values.file,
          at: positionOf(values.at, target),
          isEnglishWrong: values["english-is-wrong"] ?? false,
        });
        if (before && !values.replace && (await work.isWritten())) {
          throw new Explained(
            `${nameOf(target)} was started with file ${before.located.fileId}, and Hebrew is already written. Go on with that file, or add --replace to start over without that Hebrew.`,
          );
        }
        await work.create(files);
      }
      const { season, episode } = target;
      const skipped = goal.skipped.filter((entry) => nameOf(entry) !== nameOf(target));
      const skippedInARow = Math.max(0, goal.skippedInARow - (goal.skipped.length - skipped.length));
      await new GoalStore(tools.root).save({ ...goal, current: { season, episode }, skipped, skippedInARow });
      return `${nameOf(target)} is started.\n${await describeWork(tools, goal, work)}`;
    },
  },
  read: {
    usage: "read <from> <to>",
    async run([from, to], tools) {
      const { files } = await requireWork(tools);
      const { length } = files.base;
      const { text, last } = readPart(files, toNumber(from, "first line"), toNumber(to, "last line"));
      return last >= length ? `${text}\nThis was the end.` : `${text}\n${next(tools, `read ${last + 1} ${Math.min(length, last + MAX_LINES_AT_ONCE)}`)}`;
    },
  },
  check: {
    usage: "check",
    async run(_, tools) {
      const { goal, work, files } = await requireWork(tools);
      const { srt, report } = checkHebrew(files, await work.hebrew());
      const { conflicts } = mergeGlossary(await tools.glossaries.load(goal.imdb, goal.title), await work.names());
      return [report, ...describeConflicts(conflicts), ...(srt !== null ? [next(tools, "save")] : [])].join("\n");
    },
  },
  save: { usage: "save", run: save },
  skip: {
    usage: 'skip <season> <episode> "<reason>"',
    async run([season, episode, ...words], tools) {
      const goal = await requireGoal(tools);
      const target = await targetIn(goal, tools, [season ?? "", episode ?? ""]);
      const reason = clean(words.join(" "));
      if (!reason) throw new Explained("Give the reason, because the person will read it.");
      const others = goal.skipped.filter((entry) => nameOf(entry) !== nameOf(target));
      await new GoalStore(tools.root).save({
        ...goal,
        current: null,
        skipped: [...others, { season: target.season, episode: target.episode, reason }],
        skippedInARow: goal.skippedInARow + 1,
      });
      return `${nameOf(target)} is skipped. ${next(tools, "next")}`;
    },
  },
};

export async function runCommand([name = "", ...args]: string[], tools: Tools): Promise<string> {
  const all = { ...commands, ...tools.extra };
  const command = Object.hasOwn(all, name) ? all[name] : undefined;
  if (!command) {
    const usages = Object.values(all).map(({ usage }) => `  ${usage}`);
    throw new Explained([`Commands, each after "${tools.command}":`, ...usages].join("\n"));
  }
  return command.run(args, tools);
}

import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RunStopped } from "@/engine/errors";
import type { ModelClient } from "@/engine/model";
import { createInventedDeps } from "@/providers/fake/invented-series";
import { FileLibrary } from "@/providers/storage/file-library";
import { inFiles } from "@/server/local";
import type { ModelChoice } from "@/server/model-choice";
import { Downloads } from "./downloads";
import { runFlow } from "./flow";
import { JobStore } from "./job";
import { readEnv } from "./key";
import { Cancelled, type Choice, type Problem, type Screen, type WorkResult } from "./screen";
import { Translator } from "./translator";

const KEY = "sk-ant-api03-invented-key-for-tests";
const OTHER_KEY = "sk-proj-another-invented-key-for-tests";
const CANCEL = Symbol("cancel");
type Answer = [question: RegExp, answer: string | boolean | typeof CANCEL];

/** Answers the questions in order, and keeps everything a person would see. */
class ScriptedScreen implements Screen {
  readonly shown: string[] = [];
  constructor(private readonly answers: Answer[]) {}

  open = (title: string, text: string) => void this.shown.push(title, text);
  close = (text: string) => void this.shown.push(text);
  say = (text: string) => void this.shown.push(text);
  warn = (text: string) => void this.shown.push(`! ${text}`);

  async secret(message: string, problem: Problem): Promise<string> {
    return this.typed(message, problem);
  }
  async ask(message: string, { problem }: { problem: Problem }): Promise<string> {
    return this.typed(message, problem);
  }
  async choose<T>(message: string, choices: Choice<T>[]): Promise<T> {
    this.shown.push(...choices.map(({ label, hint }) => `- ${label}${hint ? ` (${hint})` : ""}`));
    const answer = this.next(message);
    const found = choices.find(({ label }) => label === answer);
    if (!found) throw new Error(`${message} has no choice ${String(answer)}: ${choices.map(({ label }) => label).join(", ")}`);
    return found.value;
  }
  async confirm(message: string): Promise<boolean> {
    return this.next(message) === true;
  }
  async work<T>(title: string, job: (update: (text: string) => void) => Promise<WorkResult<T>>): Promise<T> {
    this.shown.push(title);
    const { text, isOk, value } = await job((update) => this.shown.push(update));
    this.shown.push(isOk ? text : `! ${text}`);
    return value;
  }

  assertFinished(): void {
    expect(this.answers.map(([question]) => String(question))).toEqual([]);
  }

  private typed(message: string, problem: Problem): string {
    const answer = String(this.next(message));
    expect(problem(answer)).toBeUndefined();
    return answer;
  }
  private next(message: string): Answer[1] {
    this.shown.push(message);
    const [question, answer] = this.answers.shift() ?? [];
    if (!question || answer === undefined) throw new Error(`Unexpected question: ${message}`);
    expect(message).toMatch(question);
    if (answer === CANCEL) throw new Cancelled();
    return answer;
  }
}

let root: string;
let folder: string;
let envFile: string;
let calls: ModelChoice[];
let breakAt: ((choice: ModelChoice) => Error | null) | null;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "targem-flow-"));
  folder = path.join(root, "Downloads");
  envFile = path.join(root, ".env.local");
  calls = [];
  breakAt = null;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true });
});

async function run(answers: Answer[], env: Record<string, string> = {}, change?: (deps: ReturnType<typeof createInventedDeps>) => void) {
  const stores = inFiles(root);
  const deps = createInventedDeps(stores, 0);
  change?.(deps);
  const library = new FileLibrary(root);
  const screen = new ScriptedScreen(answers);
  await runFlow({
    screen,
    envFile,
    readEnv: () => readEnv(envFile, env),
    catalog: deps.source,
    library,
    downloads: new Downloads(folder),
    jobs: new JobStore(root),
    createTranslator: (choice) => {
      const model: ModelClient = {
        prices: null,
        send: (agent, request) => {
          calls.push(choice);
          const error = breakAt?.(choice);
          return error ? Promise.reject(error) : deps.model.send(agent, request);
        },
      };
      return new Translator({ createDeps: () => ({ ...deps, library, model }), runs: stores.runs, library, kv: stores.kv, pollMs: 1 });
    },
  });
  screen.assertFinished();
  expect(screen.shown.join("\n")).not.toContain(KEY);
  expect(screen.shown.join("\n")).not.toContain(OTHER_KEY);
  expect(screen.shown.join("\n")).not.toMatch(/\p{Script=Hebrew}/u);
  return screen.shown;
}

const pasted: Answer[] = [[/^Paste your API key/, KEY], [/^Save the key on this computer/, false]];
const series: Answer[] = [[/^Which series/, "quiet"], [/^Which series/, "Quiet Harbor (series, 2024)"]];
const toEpisode = (label: string): Answer[] => [
  ...series,
  [/^Which season/, "Season 1"],
  [/^What should be translated/, "One episode"],
  [/^Which episode/, label],
];
const toSeason: Answer[] = [...series, [/^Which season/, "Season 1"], [/^What should be translated/, "The whole season (12 episodes)"]];
const exit: Answer = [/^What next/, "Exit"];
const withKey = { ANTHROPIC_API_KEY: KEY };

it("translates one episode and saves it, without keeping the key", async () => {
  const shown = await run([...pasted, ...toEpisode("1. Episode 1"), [/^Episode translated successfully. Save it to Downloads\?$/, true], exit]);
  const file = path.join(folder, "Quiet Harbor S01E01.he.srt");
  expect(await readFile(file, "utf8")).toContain("-->");
  expect(shown).toContain(`Saved to ${file}`);
  expect(existsSync(envFile)).toBe(false);
  expect(calls[0]).toMatchObject({ provider: "anthropic", apiKey: KEY });
});

it("keeps the key after a yes, and does not ask for it again", async () => {
  await run([[/^Paste/, KEY], [/^Save the key/, true], ...toEpisode("1. Episode 1"), [/^Episode translated/, false], exit]);
  expect(existsSync(folder)).toBe(false);
  const shown = await run([...toEpisode("1. Episode 1"), [/^This episode is already translated. Save it to Downloads\?$/, true], exit]);
  expect(shown).toContain("Using your Anthropic key.");
  expect(shown).toContain("- 1. Episode 1 (already translated)");
  expect(await readdir(folder)).toEqual(["Quiet Harbor S01E01.he.srt"]);
});

it("does not call the model for an episode that is already translated", async () => {
  await run([...toEpisode("1. Episode 1"), [/^Episode translated/, false], exit], withKey);
  calls = [];
  await run([...toEpisode("1. Episode 1"), [/^This episode is already/, true], exit], withKey);
  expect(calls).toEqual([]);
});

it("asks which company an unclear key is from", async () => {
  await run([[/^Paste/, "sk-0123456789abcdefghij"], [/^Which company/, "OpenAI"], [/^Save the key/, false], ...toEpisode("1. Episode 1"), [/^Episode/, false], exit]);
  expect(calls[0]?.provider).toBe("openai");
});

it("asks which key to use when there are several", async () => {
  const env = { ...withKey, OPENAI_API_KEY: OTHER_KEY };
  await run([[/^Which key/, "OpenAI"], ...toEpisode("1. Episode 1"), [/^Episode/, false], exit], env);
  expect(calls[0]).toMatchObject({ provider: "openai", apiKey: OTHER_KEY });
});

it("lets the person go back at every step", async () => {
  const shown = await run(
    [
      [/^Which series/, "nothing like this"],
      [/^Which series/, "quiet"],
      [/^Which series/, "Search again"],
      ...series,
      [/^Which season/, "Choose another series"],
      ...series,
      [/^Which season/, "Season 2"],
      [/^What should/, "Go back"],
      [/^Which season/, "Season 1"],
      [/^What should/, "One episode"],
      [/^Which episode/, "Go back"],
      [/^What should/, "One episode"],
      [/^Which episode/, CANCEL],
    ],
    withKey,
  );
  expect(shown).toContain("! No series or movies found. Try another name.");
  expect(shown.at(-1)).toBe("Goodbye.");
});

it("asks again when the catalog does not answer", async () => {
  let failures = 1;
  const shown = await run([[/^Which series/, "quiet"], ...toEpisode("1. Episode 1"), [/^Episode/, false], exit], withKey, ({ source }) => {
    const search = source.suggestSeries.bind(source);
    source.suggestSeries = async (query) => {
      if (failures-- > 0) throw new Error("offline");
      return search(query);
    };
  });
  expect(shown).toContain("! The series catalog is not responding.");
});

it("starts a season only after a yes", async () => {
  const shown = await run([...toSeason, [/^12 episodes will be translated\. .*paid\. Start\?$/, false], exit], withKey);
  expect(calls).toEqual([]);
  expect(shown.at(-1)).toBe("Goodbye.");
});

it("saves a season file by file, and says what is missing", async () => {
  await run([...toEpisode("3. Episode 3"), [/^Episode/, false], exit], withKey);
  const shown = await run([...toSeason, [/^11 episodes will be translated, and 1 is already done\./, true], exit], withKey);
  const season = path.join(folder, "Quiet Harbor");
  expect(await readdir(season)).toHaveLength(11);
  expect(shown).toContain(`! 11 of 12 episodes are in ${season}\nEpisode 12: Episode 12 has no subtitles yet.`);

  calls = [];
  await run([...toSeason, [/^1 episode will be translated, and 11 are already done\./, false], exit], withKey);
  expect(calls).toEqual([]);
});

it("saves a finished season again without a question about paying", async () => {
  const short: Answer[] = [
    [/^Which series/, "hours"],
    [/^Which series/, "The Quiet Hours (series, 2019)"],
    [/^Which season/, "Season 1"],
    [/^What should/, "The whole season (6 episodes)"],
  ];
  await run([...short, [/^6 episodes/, true], exit], withKey);
  await rm(folder, { recursive: true });
  calls = [];
  const shown = await run([...short, exit], withKey);
  expect(calls).toEqual([]);
  expect(shown).toContain(`All 6 episodes are in ${path.join(folder, "The Quiet Hours")}`);
});

const refuse = (choice: ModelChoice) => (choice.apiKey === KEY ? new RunStopped("account", "The key was rejected.") : null);

it("goes on with another key after one was rejected", async () => {
  await writeFile(envFile, `ANTHROPIC_API_KEY=${KEY}\n`);
  breakAt = refuse;
  const shown = await run([
    ...toEpisode("1. Episode 1"),
    [/^Paste another key\?$/, true],
    [/^Paste your API key/, OTHER_KEY],
    [/^Save the key/, false],
    [/^Episode translated/, false],
    exit,
  ]);
  expect(shown).toContain("! The key was rejected.");
  expect(await readFile(envFile, "utf8")).toBe(`ANTHROPIC_API_KEY=${KEY}\n`);
  expect(await inFiles(root).runs.list()).toHaveLength(1);
});

it("goes on with the season from the episode that met a rejected key", async () => {
  let isRejected = false;
  breakAt = (choice) => ((isRejected ||= calls.length > 12) && choice.apiKey === KEY ? refuse(choice) : null);
  const shown = await run(
    [...toSeason, [/^12 episodes/, true], [/^Paste another/, true], [/^Paste your/, OTHER_KEY], [/^Save the key/, false], exit],
    withKey,
  );
  expect(shown.join("\n")).toContain("11 of 12 episodes are in");
  expect(shown.filter((text) => text === "Episode 1 saved")).toHaveLength(1);
  expect(shown.at(-5)).toMatch(/^! 11 of 12 [^\n]+\nEpisode 12: [^\n]+$/);
});

it("offers to continue what was stopped, and forgets it when it is finished or refused", async () => {
  breakAt = () => new RunStopped("provider_error", "Offline");
  const shown = await run([...toSeason, [/^12 episodes/, true], exit], withKey);
  expect(shown).toContain("! Stopped after 3 failures in a row. Your progress is saved.");
  expect(shown.at(-1)).toBe("Stopped. Your progress is saved. Run npm run terminal to continue.");
  breakAt = null;
  await run([[/^Continue Quiet Harbor, season 1\?$/, true], exit], withKey);
  expect(await readdir(path.join(folder, "Quiet Harbor"))).toHaveLength(11);
  await run([[/^Which series/, CANCEL]], withKey);

  await new JobStore(root).save({ imdb: "tt0000001", title: "Quiet Harbor", season: 1, episode: 2 });
  await run([[/^Continue Quiet Harbor S01E02\?$/, false], [/^Which series/, CANCEL]], withKey);
  expect(await new JobStore(root).load()).toBeNull();
});

it("offers to continue one episode after the connection was lost", async () => {
  breakAt = () => new RunStopped("provider_error", "Offline");
  await run([...toEpisode("1. Episode 1"), exit], withKey);
  breakAt = null;
  await run([[/^Continue Quiet Harbor S01E01\?$/, true], [/^Episode translated/, false], exit], withKey);
});

it("says when a saved key is hidden by one in the shell", async () => {
  breakAt = refuse;
  const save: Answer[] = [[/^Paste another/, true], [/^Paste your/, "sk-ant-api03-a-newer-invented-key"], [/^Save the key/, true]];
  const shown = await run([...toEpisode("1. Episode 1"), ...save, [/^Episode translated/, false], exit], withKey);
  expect(shown).toContain("! Your shell also sets ANTHROPIC_API_KEY, and that key will be used next time. Remove it there.");
});

it("does not ask one company for the model of another", async () => {
  breakAt = refuse;
  const other: Answer[] = [[/^Paste another/, true], [/^Paste your/, OTHER_KEY], [/^Save the key/, false]];
  const env = { ...withKey, TARGEM_MODEL: "claude-of-some-kind" };
  await run([...toEpisode("1. Episode 1"), ...other, [/^Episode translated/, false], exit], env);
  expect(calls[0]?.model).toBe("claude-of-some-kind");
  expect(calls.at(-1)).toMatchObject({ provider: "openai", model: "gpt-6.2-sol" });
});

it("explains an episode that cannot be translated, and goes on", async () => {
  const shown = await run([...toEpisode("12. Episode 12"), [/^What next/, "Translate something else"], [/^Which series/, CANCEL]], withKey);
  expect(shown).toContain("! Episode 12 has no subtitles yet.");
  expect(shown.at(-1)).toBe("Goodbye.");
});

it("keeps the translation when Downloads cannot be written", async () => {
  await writeFile(folder, "a file in the way");
  const shown = await run([...toEpisode("1. Episode 1"), [/^Episode translated/, true], exit], withKey);
  expect(shown).toContain("! Could not save to Downloads. The file is kept in data/subtitles.");
});

it("ignores the settings of a public address", async () => {
  const env = { ...withKey, ADMIN_PASSWORD: "a long password", ADDON_URL: "https://addon.example", TARGEM_ORIGIN: "https://x.example" };
  await run([...toEpisode("1. Episode 1"), [/^Episode translated/, true], exit], env);
  expect(await readdir(folder)).toHaveLength(1);
});

const toMovie = (label: string): Answer[] => [[/^Which series or movie\?$/, "lantern"], [/^Which series or movie\?$/, label]];
const movieFile = "Harbor Lantern 2016.he.srt";

it("translates a movie without asking about seasons", async () => {
  const shown = await run([...toMovie("Harbor Lantern (movie, 2016)"), [/^Movie translated successfully. Save it to Downloads\?$/, true], exit], withKey);
  expect(await readdir(folder)).toEqual([movieFile]);
  expect(shown).toContain("A movie takes longer than an episode. Keep Targem open until it is done.");
  expect(shown).toContain("Reading the movie");
  expect(shown).toContain("Harbor Lantern (2016) is ready");

  calls = [];
  await run([...toMovie("Harbor Lantern (movie, 2016)"), [/^This movie is already translated. Save it to Downloads\?$/, true], exit], withKey);
  expect(calls).toEqual([]);
});

it("asks once when Hebrew subtitles exist, and goes back after a no", async () => {
  const question = /^Hebrew subtitles already exist for this movie\. Translate it anyway\?$/;
  await run([...toMovie("Lantern Bay (movie, 2018)"), [question, false], [/^Which series/, CANCEL]], withKey);
  expect(calls).toEqual([]);
  await run([...toMovie("Lantern Bay (movie, 2018)"), [question, true], [/^Movie translated/, false], exit], withKey);
});

it("asks when nobody can say which subtitles exist", async () => {
  const question = /^We could not check which subtitles exist\. Try to translate it anyway\?$/;
  const shown = await run([...toMovie("Lantern Street (movie, 2012)"), [question, true], exit], withKey);
  expect(shown).toContain("! The subtitle library is not responding. Try again later.");
  expect(calls).toEqual([]);
  await run([[/^Continue Lantern Street \(2012\)\?$/, false], [/^Which series/, CANCEL]], withKey);
});

it("goes back to the search when a movie has nothing to translate from", async () => {
  const shown = await run([...toMovie("The Last Lantern (movie)"), ...toMovie("Lantern Winter (movie, 2021)"), [/^Which series/, CANCEL]], withKey);
  expect(shown).toContain("! This movie has no subtitles to translate from yet.");
  expect(shown).toContain("! Hebrew subtitles already exist for this movie. There are none in another language to translate from.");
  expect(calls).toEqual([]);
});

it("continues a movie after the connection was lost", async () => {
  breakAt = () => new RunStopped("provider_error", "Offline");
  await run([...toMovie("Harbor Lantern (movie, 2016)"), exit], withKey);
  breakAt = null;
  await run([[/^Continue Harbor Lantern \(2016\)\?$/, true], [/^Movie translated/, true], exit], withKey);
  expect(await readdir(folder)).toEqual([movieFile]);
  expect(await inFiles(root).runs.list()).toHaveLength(1);
});

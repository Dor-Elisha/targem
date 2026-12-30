import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Episode } from "@/engine/episode";
import { RunStopped } from "@/engine/errors";
import type { ModelClient, ModelRequest } from "@/engine/model";
import type { AgentName, StopReason } from "@/engine/types";
import { createInventedDeps } from "@/providers/fake/invented-series";
import { MemoryKv } from "@/providers/storage/kv";
import { KvGlossaryStore, KvRunStore } from "@/providers/storage/kv-store";
import { translateSeason, Translator, type Outcome } from "./translator";

const episode = (number: number): Episode => ({
  title: "Quiet Harbor",
  target: { imdb: "tt0000001", season: 1, episode: number },
});
const episodes = [1, 2, 3, 4, 5].map(episode);

let sent: { agent: AgentName; request: ModelRequest }[];
let breakAt: ((agent: AgentName) => Error | null) | null;

/** The invented series, with a model that notes its calls and can be broken. */
function setUp() {
  const kv = new MemoryKv();
  const deps = createInventedDeps({ runs: new KvRunStore(kv), glossaries: new KvGlossaryStore(kv) }, 0);
  const inner = deps.model;
  const model: ModelClient = {
    prices: null,
    async send(agent, request) {
      const error = breakAt?.(agent);
      if (error) throw error;
      sent.push({ agent, request });
      return inner.send(agent, request);
    },
  };
  const all = { ...deps, model };
  return { kv, deps: all, translator: new Translator({ createDeps: () => all, runs: all.runs, library: all.library, kv, pollMs: 1 }) };
}

beforeEach(() => {
  sent = [];
  breakAt = null;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

it("translates an episode, tells the steps in order, and does not translate it twice", async () => {
  const { translator } = setUp();
  const steps: string[] = [];
  const outcome = await translator.translate(episode(1), (text) => steps.push(text));
  expect(outcome).toMatchObject({ kind: "translated", srt: expect.stringContaining("-->") });
  const known = ["Finding subtitles", "Reading the episode", "Translating", "Translating, part 2", "Reviewing", "Checking the file", "Saving"];
  const places = steps.map((step) => known.indexOf(step));
  expect(places).not.toContain(-1);
  expect(places).toEqual([...new Set(places)].sort((a, b) => a - b));
  const calls = sent.length;
  await expect(translator.translate(episode(1), () => undefined)).resolves.toMatchObject({ kind: "already" });
  expect(sent).toHaveLength(calls);
});

it("goes on from where a run stopped, without paying twice", async () => {
  const { translator, deps } = setUp();
  breakAt = (agent) => (agent === "review" ? new RunStopped("provider_error", "Offline") : null);
  await expect(translator.translate(episode(1), () => undefined)).resolves.toEqual({
    kind: "failed",
    reason: "provider_error",
    message: "Offline",
  });
  breakAt = null;
  sent = [];
  const steps: string[] = [];
  await expect(translator.translate(episode(1), (text) => steps.push(text))).resolves.toMatchObject({ kind: "translated" });
  expect(await deps.runs.list()).toHaveLength(1);
  expect(sent.map(({ agent }) => agent)).not.toContain("analyze");
  expect(steps).not.toContain("Reading the episode");
});

it("continues a run whose process was killed", async () => {
  const { translator, deps } = setUp();
  breakAt = () => new RunStopped("provider_error", "Offline");
  await translator.translate(episode(1), () => undefined);
  const [run] = await deps.runs.list();
  await deps.runs.save({ ...run!, status: "running", stop: null });
  breakAt = null;
  await expect(translator.translate(episode(1), () => undefined)).resolves.toMatchObject({ kind: "translated" });
  expect(await deps.runs.list()).toHaveLength(1);
});

it("starts over when the finished file was deleted", async () => {
  const { translator, deps } = setUp();
  await translator.translate(episode(1), () => undefined);
  deps.library.files.clear();
  await expect(translator.translate(episode(1), () => undefined)).resolves.toMatchObject({ kind: "translated" });
  expect(await deps.runs.list()).toHaveLength(2);
});

it("looks for another file when the text itself was the problem", async () => {
  const { translator, deps } = setUp();
  breakAt = (agent) => (agent === "analyze" ? new RunStopped("refused", "Declined") : null);
  await translator.translate(episode(1), () => undefined);
  sent = [];
  await translator.translate(episode(1), () => undefined);
  expect(sent[0]?.agent).toBe("locate");
  expect(await deps.runs.list()).toHaveLength(2);
});

it("explains when the website is translating", async () => {
  const { translator, kv } = setUp();
  await kv.hold(["lock:by:owner"], "website", 60);
  await expect(translator.translate(episode(1), () => undefined)).resolves.toEqual({
    kind: "failed",
    reason: "provider_error",
    message: "Another episode is being translated",
  });
});

it("turns an unexpected error into a failure, and cleans what others wrote", async () => {
  const { translator, deps } = setUp();
  vi.spyOn(deps.library, "read").mockRejectedValue(new Error("secret detail"));
  await expect(translator.translate(episode(1), () => undefined)).resolves.toEqual({
    kind: "failed",
    reason: "provider_error",
    message: "Something went wrong. The details are in data/terminal.log.",
  });
  vi.restoreAllMocks();
  breakAt = () => new RunStopped("no_match", "\u001b[2JNo file\u202e fits.");
  await expect(translator.translate(episode(1), () => undefined)).resolves.toMatchObject({ message: "No file fits." });
});

it("uses the names of one episode in the next", async () => {
  const { translator } = setUp();
  await translateSeason([episode(1), episode(2)], (item) => translator.translate(item, () => undefined));
  const analyses = sent.filter(({ agent }) => agent === "analyze").map(({ request }) => JSON.stringify(request.messages));
  expect(analyses).toHaveLength(2);
  expect(analyses[0]).not.toContain("מירה");
  expect(analyses[1]).toContain("מירה");
});

const done: Outcome = { kind: "translated", srt: "" };
const failed = (reason: StopReason): Outcome => ({ kind: "failed", reason, message: reason });

/** Runs a season whose episodes end in the given way, and returns how many were started. */
async function seasonOf(...outcomes: Outcome[]) {
  let started = 0;
  const result = await translateSeason(episodes.slice(0, outcomes.length), async () => outcomes[started++]!);
  return { ...result, started };
}

it("goes on after an episode that cannot be translated", async () => {
  await expect(seasonOf(done, failed("no_subtitles"), { kind: "already", srt: "" })).resolves.toEqual({
    saved: 2,
    failed: [{ episode: 2, message: "no_subtitles" }],
    stoppedBy: null,
    started: 3,
  });
});

it("stops when the key cannot be used", async () => {
  await expect(seasonOf(done, failed("account"), done)).resolves.toMatchObject({ saved: 1, stoppedBy: "account", started: 2 });
});

it.each(["no_match", "no_subtitles", "refused"] as const)("does not count %s, which is about one episode", async (reason) => {
  const outcome = failed(reason);
  await expect(seasonOf(outcome, outcome, outcome, outcome)).resolves.toMatchObject({ stoppedBy: null, started: 4 });
});

it("stops after three answers in a row that cannot be used", async () => {
  const unusable = failed("bad_model_output");
  await expect(seasonOf(unusable, unusable, unusable, done)).resolves.toMatchObject({ stoppedBy: "failures", started: 3 });
});

it("stops after three failures of the connection in a row", async () => {
  const offline = failed("provider_error");
  await expect(seasonOf(offline, offline, offline, done, done)).resolves.toMatchObject({ stoppedBy: "failures", started: 3 });
  await expect(seasonOf(offline, offline, done, offline, offline)).resolves.toMatchObject({ stoppedBy: null, started: 5 });
  await expect(seasonOf(offline, failed("no_subtitles"), offline, done, done)).resolves.toMatchObject({ stoppedBy: null, started: 5 });
});

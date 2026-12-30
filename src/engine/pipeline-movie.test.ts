import { beforeEach, expect, it, vi } from "vitest";
import { FakeLibrary } from "@/providers/fake/fakes";
import { MemoryKv } from "@/providers/storage/kv";
import { KvGlossaryStore, KvRunStore } from "@/providers/storage/kv-store";
import { correctedCues, movie, movieCues, MovieModel, movieRef, movieSource } from "@tests/fixtures/movie";
import { partsOf } from "./model";
import { newRun } from "./new-run";
import { advanceRun, runPipeline } from "./pipeline";
import type { AgentName } from "./types";

let model: MovieModel;
let library: FakeLibrary;
let runs: KvRunStore;

beforeEach(() => {
  model = new MovieModel();
  library = new FakeLibrary();
  runs = new KvRunStore(new MemoryKv());
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => vi.restoreAllMocks();
});

const deps = () => ({ model, library, runs, source: movieSource, glossaries: new KvGlossaryStore(new MemoryKv()), wait: async () => undefined });
async function create() {
  const run = newRun(movie, { capUsd: null });
  await runs.save(run);
  return run.id;
}
const callsOf = (agent: AgentName) => model.calls.filter((call) => call.agent === agent).map(({ request }) => request);

it("translates a movie of two thousand lines from start to end", async () => {
  const id = await create();
  const run = await runPipeline(deps(), id);

  expect(run).toMatchObject({ status: "uploaded", stop: null, target: movieRef });
  expect(run.summary).toMatchObject({ episode: movieRef, cues: 2000, sourceFile: "Harbor.Lantern.2016.BluRay.srt", uncertain: [] });
  expect(Object.keys(run.promptVersions)).toEqual(["locateMovie", "analyze", "translate", "review", "sourceLanguage", "movie"]);
  expect(library.saves).toHaveLength(1);
  const srt = await library.read(movieRef);
  expect(srt?.match(/-->/g)).toHaveLength(movieCues.length);
  expect(srt).toContain("שורה 1999");
  expect(srt).toContain("תוקן 2000");
  expect(srt).not.toContain("שורה 2000");
});

it("tells every agent that it is a movie", async () => {
  await runPipeline(deps(), await create());
  for (const agent of ["analyze", "translate", "review"] as const) {
    for (const { system } of callsOf(agent)) expect(system).toContain("This is a movie, not an episode");
  }
  expect(JSON.stringify(callsOf("analyze")[0]?.messages)).toContain("This movie is long");
});

it("reviews in parts that each see all of the Hebrew, and reports a round once", async () => {
  const id = await create();
  await runPipeline(deps(), id);
  const requests = callsOf("review").map(({ messages }) => partsOf(messages[0]));
  expect(requests).toHaveLength(8);
  for (const [hebrew] of requests) expect(hebrew?.text).toContain("#1 שורה 1\n");
  expect(requests.slice(0, 4).map((parts) => /cues (\d+) to (\d+)/.exec(parts.at(-1)?.text ?? "")?.slice(1).map(Number))).toEqual([
    [1, 500],
    [501, 1000],
    [1001, 1500],
    [1501, 2000],
  ]);
  const source = requests[1]?.at(-1)?.text ?? "";
  expect(source).toContain("Line 501");
  expect(source).not.toContain("Line 500\n");

  const events = await runs.events(id);
  const rounds = events.flatMap((event) => (event.type === "review" ? [[event.round, event.issues.length]] : []));
  expect(rounds).toEqual([[1, correctedCues.length], [2, 0]]);
  expect(events.filter(({ type }) => type === "fix")).toHaveLength(correctedCues.length);
});

it("asks for many corrections in several requests", async () => {
  await runPipeline(deps(), await create());
  const fixes = callsOf("translate").filter(({ messages }) => partsOf(messages[0]).at(-1)?.text.startsWith("Correct"));
  expect(fixes).toHaveLength(2);
});

it("asks the model at most once in every slice after the search", async () => {
  const id = await create();
  const amounts: number[] = [];
  for (let isFirst = true, isDone = false; !isDone; isFirst = false) {
    const before = model.calls.length;
    ({ isDone } = await advanceRun(deps(), id, { isFirst }));
    amounts.push(model.calls.length - before);
  }
  expect(Math.max(...amounts.slice(1))).toBe(1);
});

it.each<[AgentName, number]>([
  ["locate", 2],
  ["analyze", 5],
  ["translate", 30],
  ["review", 3],
  // The second request for corrections, after fifty scenes and the first one.
  ["translate", 52],
])("goes on after %s broke at its request %i, without asking twice", async (agent, call) => {
  const undisturbed = await create();
  await runPipeline(deps(), undisturbed);
  const expected = await library.read(movieRef);
  const total = model.calls.length;

  library = new FakeLibrary();
  model = new MovieModel();
  model.breakAt = { agent, call };
  const id = await create();
  await expect(runPipeline(deps(), id)).resolves.toMatchObject({ status: "stopped" });
  await expect(runPipeline(deps(), id)).resolves.toMatchObject({ status: "uploaded" });
  await expect(library.read(movieRef)).resolves.toBe(expected);
  // Only the search starts over, because nothing of it is kept until it ends.
  expect(model.calls.length - total).toBe(agent === "locate" ? 1 : 0);
});

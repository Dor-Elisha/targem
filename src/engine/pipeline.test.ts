import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { FakeLibrary, FakeModel, FakeSource, textReply, toolReply, type FakeReply } from "@/providers/fake/fakes";
import { FileLibrary } from "@/providers/storage/file-library";
import { FileGlossaryStore, FileRunStore } from "@/providers/storage/file-store";
import { toSrt } from "@tests/fixtures/cues";
import { alignedCues, analysisOf, hebrewFor } from "@tests/fixtures/episode";
import { RunStopped } from "./errors";
import { newRun } from "./new-run";
import { advanceRun, runPipeline } from "./pipeline";
import type { AgentName, ReviewIssue, RunEvent } from "./types";

const imdb = "tt1000001";
const target = { imdb, season: 2, episode: 1 };
const source = { imdb, season: 5, episode: 1 };

const analysis = {
  ...analysisOf(alignedCues, [10, 20]),
  additions: { characters: [], terms: [{ source: "tide bell", hebrew: "פעמון הגאות" }] },
};
const scene1 = textReply({ cues: hebrewFor(1, 10) });
const scene2 = textReply({ cues: hebrewFor(11, 20) });
const noIssues = textReply({ issues: [] });
const issue = (cue: number): ReviewIssue => ({ cue, kind: "wording", severity: "medium", reason: "Stiff", suggestion: null });
const fixed = (cue: number, line: string) => textReply({ cues: [{ cue, lines: [line], confidence: "high", note: null }] });
const crash = new Error("killed");

const locateReplies = (fileId = "good"): FakeReply[] => [
  toolReply([
    { name: "list_episodes", input: { imdb, season: 2 } },
    { name: "list_subtitles", input: source },
  ]),
  toolReply([{ name: "inspect_subtitle", input: { fileId } }]),
  toolReply([
    {
      name: "submit_choice",
      input: {
        outcome: "found",
        explanation: "The title matches.",
        source,
        kitsuId: null,
        fileId,
        evidence: "confirmed",
      },
    },
  ]),
];

let runs: FileRunStore;
let glossaries: FileGlossaryStore;
let library: FakeLibrary;
let waits: number[];

beforeEach(async () => {
  const root = await mkdtemp(path.join(tmpdir(), "targem-"));
  runs = new FileRunStore(root);
  glossaries = new FileGlossaryStore(root);
  library = new FakeLibrary();
  waits = [];
});

const subtitles = new FakeSource({
  series: [],
  episodes: [{ imdb, season: 2, episode: 1, name: "The Lamp", released: null }],
  subtitles: [
    { file: { id: "good", lang: "eng", fileName: "a.srt", url: "https://subs5.strem.io/a" }, ref: source, text: toSrt(alignedCues) },
  ],
});

async function create() {
  const created = newRun({ title: "Quiet Harbor", target });
  await runs.save(created);
  return created;
}

async function run(id: string, script: Partial<Record<AgentName, FakeReply[]>>, from = subtitles) {
  const model = new FakeModel(script);
  const { length } = await runs.events(id);
  const wait = async (ms: number) => void waits.push(ms);
  const deps = { model, source: from, library, runs, glossaries, wait };
  const record = await runPipeline(deps, id);
  const events: RunEvent[] = await runs.events(id, length);
  const agents = model.calls.map((call) => call.agent);
  return { record, events, model, agents };
}

const everything = (changes: Partial<Record<AgentName, FakeReply[]>> = {}) => ({
  locate: locateReplies(),
  analyze: [textReply(analysis)],
  translate: [scene1, scene2],
  review: [noIssues],
  ...changes,
});

it("translates, uploads once, verifies and learns the new terms", async () => {
  const { id } = await create();
  const { record, events } = await run(id, everything());

  expect(record).toMatchObject({ status: "uploaded", stop: null });
  expect(record.summary).toMatchObject({
    title: "Quiet Harbor",
    episode: target,
    cues: 20,
    uncertain: [],
    missingRefs: ["jpn", "ara", "por"],
    added: ["tide bell: פעמון הגאות"],
  });
  expect(Object.keys(record.promptVersions)).toEqual(["locate", "analyze", "translate", "review", "sourceLanguage"]);
  expect(library.saves).toHaveLength(1);
  expect(library.saves[0]).toMatchObject({ ...target, title: "Quiet Harbor" });
  expect(library.saves[0]?.srt).toContain("שורה 20");
  expect((await glossaries.load(imdb, "")).terms).toMatchObject([{ source: "tide bell", approved: false }]);

  expect(await runs.get(id)).toEqual(record);
  expect(await runs.events(id)).toEqual(events);
  expect(events.flatMap((e) => (e.type === "step" && e.status === "done" ? [e.step] : []))).toEqual([
    "locate",
    "analyze",
    "translate",
    "review",
    "check",
    "publish",
  ]);
  expect(events.at(-1)).toMatchObject({ type: "finished" });
});

it("reports each finished scene once", async () => {
  const { events } = await run((await create()).id, everything());
  const scenes = events.flatMap((e) => (e.type === "scene" ? [[e.done, e.total]] : []));
  expect(scenes).toEqual([[0, 2], [1, 2], [2, 2]]);
});

it("leaves a file on this computer when the library is a folder", async () => {
  const files = new FileLibrary(await mkdtemp(path.join(tmpdir(), "targem-")));
  const deps = { source: subtitles, library: files, runs, glossaries, wait: async () => undefined };
  const first = await runPipeline({ ...deps, model: new FakeModel(everything()) }, (await create()).id);
  expect(first.status).toBe("uploaded");
  await expect(files.read(target)).resolves.toContain("שורה 20");

  const again = await runPipeline({ ...deps, model: new FakeModel({}) }, (await create()).id);
  expect(again.stop?.reason).toBe("already_uploaded");
});

it("fails before any model call when the library does not answer", async () => {
  library.listError = new RunStopped("provider_error", "The addon rejected the password.");
  const { record, model, events } = await run((await create()).id, everything());
  expect(record).toMatchObject({ status: "stopped", stop: { message: "The addon rejected the password." } });
  expect(model.calls).toEqual([]);
  expect(events.at(-1)).toMatchObject({ type: "stopped", reason: "provider_error" });
});

it("does not call the model for an episode that is already uploaded", async () => {
  library.files.set("tt1000001:2:1", "old");
  const { record, agents } = await run((await create()).id, everything());
  expect(record.stop).toEqual({ reason: "already_uploaded", message: "Quiet Harbor S02E01 is already translated." });
  expect(agents).toEqual([]);
  expect(library.saves).toEqual([]);
});

it("does not count Japanese as missing for a series made in English", async () => {
  const analyzed = textReply({ ...analysis, originalLanguage: "eng" });
  const { record } = await run((await create()).id, everything({ analyze: [analyzed] }));
  expect(record.summary?.missingRefs).toEqual(["ara", "por"]);
});

it("translates from the original language when that is all there is, and does not call it missing", async () => {
  const japanese = new FakeSource({
    series: [],
    episodes: [{ imdb, season: 2, episode: 1, name: "The Lamp", released: null }],
    subtitles: [
      { file: { id: "original", lang: "jpn", fileName: "b.srt", url: "https://subs5.strem.io/b" }, ref: source, text: toSrt(alignedCues) },
    ],
  });
  const { record, model } = await run((await create()).id, everything({ locate: locateReplies("original"), analyze: [textReply({ ...analysis, sourceIsOriginal: true })] }), japanese);
  expect(record).toMatchObject({ status: "uploaded", summary: { sourceLang: "jpn", missingRefs: ["ara", "por"] } });
  for (const { agent, request } of model.calls.filter(({ agent }) => agent !== "locate")) {
    expect(JSON.stringify(request.messages), agent).toContain("JPN Line 1");
  }
});

it("does not overwrite an episode that was uploaded while it was working", async () => {
  const uploadMeanwhile = () => {
    library.files.set("tt1000001:2:1", "other");
    return noIssues;
  };
  const { record } = await run((await create()).id, everything({ review: [uploadMeanwhile] }));
  expect(record.stop?.reason).toBe("already_uploaded");
  expect(library.saves).toEqual([]);
});

it("fixes what the review found and reviews again", async () => {
  const script = everything({
    translate: [scene1, scene2, fixed(4, "שורה טובה")],
    review: [textReply({ issues: [issue(4)] }), noIssues],
  });
  const { record, events, agents } = await run((await create()).id, script);
  expect(record.summary?.uncertain).toEqual([]);
  expect(agents.filter((agent) => agent === "review")).toHaveLength(2);
  expect(events).toContainEqual(expect.objectContaining({ type: "fix", cue: 4, before: ["שורה 4"], after: ["שורה טובה"] }));
  expect(library.saves[0]?.srt).toContain("שורה טובה");
});

it("stops reviewing after two rounds and lists the last fixes as uncertain", async () => {
  const script = everything({
    translate: [scene1, scene2, fixed(4, "ראשון"), fixed(4, "שני")],
    review: [textReply({ issues: [issue(4)] }), textReply({ issues: [issue(4)] })],
  });
  const { record, agents } = await run((await create()).id, script);
  expect(record.status).toBe("uploaded");
  expect(agents.filter((agent) => agent === "review")).toHaveLength(2);
  expect(record.summary?.uncertain).toEqual([
    { cue: 4, time: expect.stringMatching(/^\d\d:\d\d\.\d$/), text: "שני", reason: "Corrected in the last review and not checked again" },
  ]);
});

it("uploads low-confidence lines and lists them", async () => {
  const [first, ...rest] = hebrewFor(1, 10);
  const doubtful = textReply({ cues: [{ ...first, confidence: "low", note: "לא ברור מי מדבר" }, ...rest] });
  const { record } = await run((await create()).id, everything({ translate: [doubtful, scene2] }));
  expect(record).toMatchObject({ status: "uploaded", summary: { uncertain: [{ cue: 1, reason: "לא ברור מי מדבר" }] } });
});

const withNiqqud = textReply({ cues: hebrewFor(1, 10).map((c) => (c.cue === 2 ? { ...c, lines: ["שָׁלוֹם"] } : c)) });

it("sends blocking file errors back once", async () => {
  const script = everything({ translate: [withNiqqud, scene2, fixed(2, "שלום")] });
  const { record, model } = await run((await create()).id, script);
  expect(record.status).toBe("uploaded");
  expect(JSON.stringify(model.calls.at(-1)?.request.messages)).toContain("niqqud");
  expect(record.summary?.uncertain).toMatchObject([{ cue: 2 }]);
});

it("does not upload a file that still has errors", async () => {
  const script = everything({ translate: [withNiqqud, scene2, fixed(2, "שָׁלוֹם")] });
  const { record } = await run((await create()).id, script);
  expect(record.stop).toMatchObject({ reason: "file_errors", message: expect.stringContaining("cue 2: niqqud") });
  expect(library.saves).toEqual([]);
});

it("continues from the last finished scene", async () => {
  const { id } = await create();
  const first = await run(id, everything({ translate: [scene1, crash] }));
  expect(first.record).toMatchObject({
    status: "stopped",
    stop: { reason: "provider_error", message: "Something went wrong. The details are in the log." },
  });

  const second = await run(id, { translate: [scene2], review: [noIssues] });
  expect(second.agents).toEqual(["translate", "review"]);
  expect(second.record).toMatchObject({ status: "uploaded", stop: null });
  expect(second.record.spentUsd).toBeGreaterThan(first.record.spentUsd);
});

it("does not repeat a finished review round", async () => {
  const { id } = await create();
  await run(id, everything({ translate: [scene1, scene2, fixed(4, "טוב")], review: [textReply({ issues: [issue(4)] }), crash] }));
  const second = await run(id, { review: [noIssues] });
  expect(second.agents).toEqual(["review"]);
  expect(library.saves[0]?.srt).toContain("טוב");
});

it("recognises its own upload after a crash", async () => {
  const { id } = await create();
  library.saveError = crash;
  const first = await run(id, everything());
  expect(first.record).toMatchObject({ status: "stopped", uploadStarted: true });
  expect(library.files.has("tt1000001:2:1")).toBe(true);

  library.saveError = null;
  const second = await run(id, {});
  expect(second.record.status).toBe("uploaded");
  expect(second.agents).toEqual([]);
});

it("waits for the library to serve the new file", async () => {
  library.staleReads = 2;
  const { record } = await run((await create()).id, everything());
  expect(record.status).toBe("uploaded");
  expect(waits).toEqual([10_000, 10_000]);
});

it("does not claim success, or learn terms, when the copy never matches", async () => {
  library.staleReads = 6;
  const { record } = await run((await create()).id, everything());
  expect(record.stop).toMatchObject({ reason: "provider_error", message: expect.stringContaining("does not match") });
  expect(waits).toHaveLength(5);
  expect((await glossaries.load(imdb, "")).terms).toEqual([]);
});

it("continues with a higher cap, counting what was already spent", async () => {
  const created = await create();
  const { id } = created;
  await runs.save({ ...created, capUsd: 0.5 });
  const first = await run(id, everything());
  expect(first.record.stop?.reason).toBe("budget");
  expect(first.record.spentUsd).toBeGreaterThan(0);

  await runs.save({ ...first.record, capUsd: 3 });
  const second = await run(id, everything({ locate: [] }));
  expect(second.record.status).toBe("uploaded");
  const costs = [...first.events, ...second.events].flatMap((e) => (e.type === "model_call" ? [e.costUsd ?? 0] : []));
  expect(second.record.spentUsd).toBeCloseTo(costs.reduce((a, b) => a + b, 0));
});

/** Runs slice after slice, each with fresh objects, the way separate requests would. */
async function runInSlices(id: string, script: Partial<Record<AgentName, FakeReply[]>>) {
  const model = new FakeModel(script);
  const callsPerSlice: number[] = [];
  for (let isFirst = true; ; isFirst = false) {
    const before = model.calls.length;
    const deps = { model, source: subtitles, library, runs, glossaries, wait: async () => undefined };
    const { run, isDone } = await advanceRun(deps, id, { isFirst });
    callsPerSlice.push(model.calls.length - before);
    if (isDone) return { record: run, callsPerSlice };
  }
}

const withOneFix = () =>
  everything({
    translate: [scene1, scene2, fixed(4, "שורה טובה")],
    review: [textReply({ issues: [issue(4)] }), noIssues],
  });

const withoutTimes = (events: RunEvent[]) =>
  events.map((event) => ({ ...event, at: "", ...(event.type === "model_call" && { ms: 0 }) }));

it("gives the same result in slices as in one go", async () => {
  const whole = await create();
  const { record } = await run(whole.id, withOneFix());
  const uploaded = library.saves[0]?.srt;
  library.files.clear();
  await glossaries.save({ imdb, title: "Quiet Harbor", characters: [], terms: [] });

  const sliced = await create();
  const result = await runInSlices(sliced.id, withOneFix());
  expect(result.record).toEqual({ ...record, id: sliced.id, createdAt: sliced.createdAt });
  expect(library.saves[1]?.srt).toBe(uploaded);
  expect(withoutTimes(await runs.events(sliced.id))).toEqual(withoutTimes(await runs.events(whole.id)));
});

it("does one saved piece of work in each slice", async () => {
  const { callsPerSlice } = await runInSlices((await create()).id, withOneFix());
  // locate, analyze, two scenes, find, fix, find again, nothing to fix, file, publish
  expect(callsPerSlice).toEqual([3, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
});

it("asks the library for its list only at the start and before publishing", async () => {
  let lists = 0;
  const list = library.list.bind(library);
  library.list = () => {
    lists++;
    return list();
  };
  await runInSlices((await create()).id, everything());
  expect(lists).toBe(2);
});

it("does nothing when a slice arrives after the run ended", async () => {
  const { id } = await create();
  await runInSlices(id, everything({ translate: [scene1, crash] }));
  const stopped = await runs.get(id);
  const events = await runs.events(id);

  const deps = { model: new FakeModel({}), source: subtitles, library, runs, glossaries, wait: async () => undefined };
  expect(await advanceRun(deps, id, { isFirst: false })).toEqual({ run: stopped, isDone: true });
  expect(await runs.events(id)).toEqual(events);
});

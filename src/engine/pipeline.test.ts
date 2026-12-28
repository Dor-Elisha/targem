import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { FakeAddon, FakeModel, FakeSource, textReply, toolReply, type FakeReply } from "@/providers/fakes";
import { FileGlossaryStore, FileRunStore } from "@/providers/file-store";
import { toSrt } from "@tests/fixtures/cues";
import { alignedCues, analysisOf, hebrewFor } from "@tests/fixtures/episode";
import { RunStopped } from "./errors";
import { runPipeline } from "./pipeline";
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

const locateReplies: FakeReply[] = [
  toolReply([
    { name: "list_episodes", input: { imdb, season: 2 } },
    { name: "list_subtitles", input: source },
  ]),
  toolReply([{ name: "inspect_subtitle", input: { fileId: "good" } }]),
  toolReply([
    {
      name: "submit_choice",
      input: {
        outcome: "found",
        explanation: "The title matches.",
        title: "Quiet Harbor",
        target,
        source,
        kitsuId: null,
        fileId: "good",
        evidence: "confirmed",
      },
    },
  ]),
];

let runs: FileRunStore;
let glossaries: FileGlossaryStore;
let addon: FakeAddon;
let waits: number[];

beforeEach(async () => {
  const root = await mkdtemp(path.join(tmpdir(), "targem-"));
  runs = new FileRunStore(root);
  glossaries = new FileGlossaryStore(root);
  addon = new FakeAddon();
  waits = [];
});

const library = new FakeSource({
  series: [],
  episodes: [{ imdb, season: 2, episode: 1, name: "The Lamp", released: null }],
  subtitles: [
    { file: { id: "good", lang: "eng", fileName: "a.srt", url: "https://subs5.strem.io/a" }, ref: source, text: toSrt(alignedCues) },
  ],
});

const create = (changes: { input?: string } = {}) =>
  runs.create({ input: "Quiet Harbor S02E01", ...changes });

async function run(id: string, script: Partial<Record<AgentName, FakeReply[]>>) {
  const model = new FakeModel(script);
  const events: RunEvent[] = [];
  const wait = async (ms: number) => void waits.push(ms);
  const deps = { model, source: library, addon, runs, glossaries, wait };
  const record = await runPipeline(deps, id, (event) => events.push(event));
  const agents = model.calls.map((call) => call.agent);
  return { record, events, model, agents };
}

const everything = (changes: Partial<Record<AgentName, FakeReply[]>> = {}) => ({
  locate: [...locateReplies],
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
  expect(Object.keys(record.promptVersions)).toEqual(["locate", "analyze", "translate", "review"]);
  expect(addon.uploads).toHaveLength(1);
  expect(addon.uploads[0]).toMatchObject({ ...target, title: "Quiet Harbor" });
  expect(addon.uploads[0]?.srt).toContain("שורה 20");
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

it("fails before any model call when the addon does not answer", async () => {
  addon.listError = new RunStopped("provider_error", "The addon rejected the password.");
  const { record, model, events } = await run((await create()).id, everything());
  expect(record).toMatchObject({ status: "stopped", stop: { message: "The addon rejected the password." } });
  expect(model.calls).toEqual([]);
  expect(events.at(-1)).toMatchObject({ type: "stopped", reason: "provider_error" });
});

it("stops after locating an episode that is already uploaded", async () => {
  addon.files.set("tt1000001:2:1", "old");
  const { record, agents } = await run((await create()).id, everything());
  expect(record.stop).toEqual({ reason: "already_uploaded", message: "Quiet Harbor S02E01 is already in the cloud." });
  expect(new Set(agents)).toEqual(new Set(["locate"]));
  expect(addon.uploads).toEqual([]);
});

it.each(["Quiet Harbor S02E01", " quiet  harbor: s2 e1 ", "Quiet Harbor 2x01"])(
  "pays for nothing when the cloud already lists %j",
  async (input) => {
    addon.files.set("tt1000001:2:1", "old");
    addon.titles.set("tt1000001:2:1", "Quiet Harbor");
    const { record, agents } = await run((await create({ input })).id, everything());
    expect(record.stop?.message).toBe("Quiet Harbor S02E01 is already in the cloud.");
    expect(agents).toEqual([]);
  },
);

it.each(["Quiet Harbor S02E02", "Quiet Harbor Nights S02E01", "S02E01"])(
  "does not mistake %j for an episode in the cloud",
  async (input) => {
    addon.files.set("tt1000001:2:1", "old");
    addon.titles.set("tt1000001:2:1", "Quiet Harbor");
    const { agents } = await run((await create({ input })).id, everything());
    expect(agents).toContain("locate");
  },
);

it("does not overwrite an episode that was uploaded while it was working", async () => {
  const uploadMeanwhile = () => {
    addon.files.set("tt1000001:2:1", "other");
    return noIssues;
  };
  const { record } = await run((await create()).id, everything({ review: [uploadMeanwhile] }));
  expect(record.stop?.reason).toBe("already_uploaded");
  expect(addon.uploads).toEqual([]);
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
  expect(addon.uploads[0]?.srt).toContain("שורה טובה");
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
  expect(JSON.stringify(model.calls.at(-1)?.params.messages)).toContain("niqqud");
  expect(record.summary?.uncertain).toMatchObject([{ cue: 2 }]);
});

it("does not upload a file that still has errors", async () => {
  const script = everything({ translate: [withNiqqud, scene2, fixed(2, "שָׁלוֹם")] });
  const { record } = await run((await create()).id, script);
  expect(record.stop).toMatchObject({ reason: "file_errors", message: expect.stringContaining("cue 2: niqqud") });
  expect(addon.uploads).toEqual([]);
});

it("continues from the last finished scene", async () => {
  const { id } = await create();
  const first = await run(id, everything({ translate: [scene1, crash] }));
  expect(first.record).toMatchObject({
    status: "stopped",
    stop: { reason: "provider_error", message: "Something went wrong. The details are in the server log." },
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
  expect(addon.uploads[0]?.srt).toContain("טוב");
});

it("recognises its own upload after a crash", async () => {
  const { id } = await create();
  addon.uploadError = crash;
  const first = await run(id, everything());
  expect(first.record).toMatchObject({ status: "stopped", uploadStarted: true });
  expect(addon.files.has("tt1000001:2:1")).toBe(true);

  addon.uploadError = null;
  const second = await run(id, {});
  expect(second.record.status).toBe("uploaded");
  expect(second.agents).toEqual([]);
});

it("waits for the addon to serve the new file", async () => {
  addon.staleReads = 2;
  const { record } = await run((await create()).id, everything());
  expect(record.status).toBe("uploaded");
  expect(waits).toEqual([10_000, 10_000]);
});

it("does not claim success, or learn terms, when the copy never matches", async () => {
  addon.staleReads = 6;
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
  const costs = [...first.events, ...second.events].flatMap((e) => (e.type === "model_call" ? [e.costUsd] : []));
  expect(second.record.spentUsd).toBeCloseTo(costs.reduce((a, b) => a + b, 0));
});

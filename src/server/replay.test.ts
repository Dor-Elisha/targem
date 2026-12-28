import { expect, it } from "vitest";
import { recording } from "@/recordings";
import { REPLAY_MS, ReplayRuns } from "./replay";

const { run, events } = recording;
const episode = { title: run.title, target: run.target };
const recordedMs = (index: number) => Date.parse(events[index]!.at) - Date.parse(run.createdAt);
const scale = REPLAY_MS / recordedMs(events.length - 1);
const offset = (index: number) => Math.round(recordedMs(index) * scale);

/** Time moves only when the replay waits. */
function setUp() {
  const clock = { now: Date.parse("2030-01-01T00:00:00.000Z") };
  const wait = async (ms: number) => void (clock.now += ms);
  return { clock, runs: new ReplayRuns(recording, { now: () => clock.now, wait }) };
}

async function start(runs: ReplayRuns): Promise<string> {
  const result = await runs.start(episode);
  if (!result.ok) throw new Error("The replay did not start");
  return result.id;
}

it("replays every event within 40 seconds, in the recorded proportions", async () => {
  const { clock, runs } = setUp();
  const begin = clock.now;
  const id = await start(runs);
  const seen: number[] = [];
  for await (const { id: position, event } of runs.follow(id)) {
    expect(event).toEqual({ ...events[position], at: new Date(begin + offset(position)).toISOString() });
    seen.push(clock.now - begin);
  }
  expect(seen).toEqual(events.map((_, index) => offset(index)));
  expect(seen.at(-1)).toBe(40_000);
});

it("shows only what has happened so far", async () => {
  const { clock, runs } = setUp();
  const id = await start(runs);
  clock.now += 10_000;
  await expect(runs.get(id)).resolves.toMatchObject({ status: "running", summary: null });
  const past = await runs.events(id);
  expect(past.at(-1)).toMatchObject({ type: "step", step: "analyze", status: "started" });

  clock.now += REPLAY_MS;
  await expect(runs.get(id)).resolves.toMatchObject({ status: "uploaded", summary: run.summary });
  await expect(runs.events(id)).resolves.toHaveLength(events.length);
});

it("continues from a position and keeps visitors apart", async () => {
  const { clock, runs } = setUp();
  const first = await start(runs);
  clock.now += 5_000;
  const second = await start(runs);
  expect(second).not.toBe(first);
  const next = await runs.follow(second, 3).next();
  expect(next.value).toMatchObject({ id: 3, event: { type: events[3]!.type } });
});

it("lists the original run as finished", async () => {
  const { runs } = setUp();
  const [original, ...others] = await runs.list();
  expect(others).toEqual([]);
  expect(original).toMatchObject({ createdAt: run.createdAt, status: "uploaded" });
  await expect(runs.get(original!.id)).resolves.toEqual(original);
});

it("refuses other episodes, resuming and ids it did not make", async () => {
  const { clock, runs } = setUp();
  const other = { ...episode, target: { ...episode.target, episode: 1 } };
  await expect(runs.start(other)).resolves.toEqual({
    ok: false,
    activeId: null,
    error: "Only Black Clover S02E12 is in the demo",
  });
  await expect(runs.resume()).resolves.toEqual({ ok: false, activeId: null });
  const future = `demo-${(clock.now + 3_600_000).toString(36)}`;
  for (const id of ["", "demo-", "demo-!", "../x", future]) await expect(runs.get(id)).resolves.toBeNull();
});

it("ships a recording without addresses or whole subtitle files", () => {
  const text = JSON.stringify(recording);
  expect(text).not.toMatch(/https?:/);
  expect(text.length).toBeLessThan(20_000);
});

it("quotes only a few lines of each subtitle file", () => {
  const quotes = events.flatMap((event) =>
    event.type === "tool_call" && event.tool === "inspect_subtitle" ? [event.result.split("<subtitle_data>\n")[1]] : [],
  );
  expect(quotes).toHaveLength(3);
  for (const quote of quotes) expect(quote?.split("\n")).toHaveLength(4);
});

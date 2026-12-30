import { describe, expect, it } from "vitest";
import type { RunEvent, RunEventBody, StepName } from "@/engine/types";
import { readProgress } from "./progress";
import { currentStage, nextStage, ringOf } from "./stage";

const START = Date.parse("2026-01-01T00:00:00.000Z");
const HOUR = 3_600_000;
const event = (body: RunEventBody, seconds = 0): RunEvent => ({ ...body, at: new Date(START + seconds * 1000).toISOString() });
const started = (step: StepName, seconds = 0) => event({ type: "step", step, status: "started" }, seconds);
const done = (step: StepName) => event({ type: "step", step, status: "done" });
const stopped = event({ type: "stopped", reason: "provider_error", message: "" });
const scene = (count: number) => event({ type: "scene", done: count, total: 8 });
const finished = (...steps: StepName[]) => steps.flatMap((step) => [started(step), done(step)]);

describe("the stage a page opens on", () => {
  it.each([
    ["the first agent before anything happened", [], "locate"],
    ["the agent that works", [...finished("locate"), started("analyze")], "analyze"],
    ["the next agent between two steps", finished("locate"), "analyze"],
    ["the agent that stopped", [...finished("locate", "analyze"), started("translate"), stopped], "translate"],
    ["saving after the last agent", finished("locate", "analyze", "translate", "review"), "saving"],
    ["saving when the check stopped", [...finished("locate", "analyze", "translate", "review"), started("check"), stopped], "saving"],
  ])("is %s", (_, events, stage) => {
    expect(currentStage(readProgress(events))).toBe(stage);
  });
});

describe("the stage that follows", () => {
  it("waits for the agent that is shown", () => {
    expect(nextStage("locate", readProgress([started("locate")]))).toBeNull();
    expect(nextStage("locate", readProgress([started("locate"), stopped]))).toBeNull();
  });

  it("goes one agent at a time, even when the run is further", () => {
    const progress = readProgress([...finished("locate", "analyze"), started("translate")]);
    expect(nextStage("locate", progress)).toBe("analyze");
    expect(nextStage("analyze", progress)).toBe("translate");
    expect(nextStage("translate", progress)).toBeNull();
  });

  it("ends with saving", () => {
    const progress = readProgress(finished("locate", "analyze", "translate", "review", "check", "publish"));
    expect(nextStage("review", progress)).toBe("saving");
    expect(nextStage("saving", progress)).toBeNull();
  });
});

describe("the ring", () => {
  const working = readProgress([started("analyze")]);

  it("is empty before the work and closed only after it", () => {
    expect(ringOf("review", working, START + HOUR, 1)).toBe(0);
    expect(ringOf("analyze", working, START + HOUR, 1)).toBeLessThan(0.95);
    expect(ringOf("analyze", readProgress(finished("analyze")), START, 1)).toBe(1);
  });

  it("grows with time, faster in the demo", () => {
    const at = (seconds: number, pace = 1) => ringOf("analyze", working, START + seconds * 1000, pace);
    expect(at(0)).toBe(0);
    expect(at(30)).toBeGreaterThan(at(10));
    expect(at(10, 6)).toBeCloseTo(at(60));
  });

  it("is not negative when a clock is behind", () => {
    expect(ringOf("analyze", working, START - HOUR, 1)).toBe(0);
  });

  it("stands still after the agent stopped", () => {
    const progress = readProgress([started("analyze"), event({ type: "stopped", reason: "provider_error", message: "" }, 20)]);
    expect(ringOf("analyze", progress, START + HOUR, 1)).toBe(ringOf("analyze", working, START + 20_000, 1));
  });

  it("follows the finished scenes of Translate", () => {
    const events = [started("translate"), scene(0), scene(5)];
    const ring = (now: number) => ringOf("translate", readProgress(events), now, 1);
    expect(ring(START)).toBe(5 / 8);
    expect(ring(START + HOUR)).toBeLessThan(6 / 8);
    expect(ringOf("translate", readProgress([...events, scene(8)]), START, 1)).toBeLessThan(1);
  });

  it("follows time for Translate in a run stored without scenes", () => {
    const old = readProgress([started("translate")]);
    expect(ringOf("translate", old, START + 50_000, 1)).toBeGreaterThan(0.3);
  });
});

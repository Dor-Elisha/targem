import { expect, it } from "vitest";
import type { RunEvent, RunEventBody } from "@/engine/types";
import { readProgress } from "./progress";

const at = "2026-01-01T00:00:00.000Z";
const events = (...bodies: RunEventBody[]): RunEvent[] => bodies.map((body) => ({ ...body, at }));
const call = (inputTokens: number): RunEventBody => ({
  type: "model_call",
  agent: "locate",
  inputTokens,
  cachedTokens: 0,
  outputTokens: 1,
  costUsd: 0,
  ms: 5,
  stopReason: "end_turn",
});

it("starts with every step waiting", () => {
  const { steps } = readProgress([]);
  expect(steps.map((s) => s.status)).toEqual(Array(6).fill("waiting"));
});

it("puts calls under the step they belong to", () => {
  const { steps } = readProgress(
    events(
      { type: "step", step: "locate", status: "started" },
      call(1),
      { type: "step", step: "locate", status: "done", summary: "Season 1" },
      { type: "step", step: "analyze", status: "started" },
      call(2),
    ),
  );
  expect(steps[0]).toMatchObject({ status: "done", summary: "Season 1", activity: [{ inputTokens: 1 }] });
  expect(steps[1]).toMatchObject({ status: "working", activity: [{ inputTokens: 2 }] });
});

it("marks the step a run stopped in, until it is resumed", () => {
  const stopped = events(
    { type: "step", step: "locate", status: "started" },
    { type: "stopped", reason: "budget", message: "" },
  );
  expect(readProgress(stopped).steps[0]?.status).toBe("stopped");
  const resumed = [...stopped, ...events({ type: "step", step: "locate", status: "started" })];
  expect(readProgress(resumed).steps[0]?.status).toBe("working");
});

it("explains each correction with the problem that led to it", () => {
  const issue = { cue: 4, kind: "gender" as const, severity: "high" as const, reason: "Mira is a woman", suggestion: null };
  const { corrections } = readProgress(
    events(
      { type: "review", round: 1, issues: [issue] },
      { type: "fix", cue: 4, before: ["א"], after: ["ב"] },
      { type: "fix", cue: 9, before: ["ג"], after: ["ד"] },
    ),
  );
  expect(corrections).toEqual([
    { cue: 4, kind: "gender", reason: "Mira is a woman", before: ["א"], after: ["ב"] },
    { cue: 9, kind: "file rules", reason: null, before: ["ג"], after: ["ד"] },
  ]);
});

it("counts finished scenes, also when one is reported again after a resume", () => {
  const scene = (done: number): RunEventBody => ({ type: "scene", done, total: 8 });
  expect(readProgress([]).scenes).toBeNull();
  expect(readProgress(events(scene(0), scene(1), scene(2), scene(0), scene(2))).scenes).toEqual({ done: 2, total: 8, at });
});

it("knows when a step last started and when anything last happened", () => {
  const start = (time: string): RunEvent => ({ type: "step", step: "locate", status: "started", at: time });
  const later = "2026-01-01T00:05:00.000Z";
  expect(readProgress([])).toMatchObject({ lastAt: null, steps: [{ startedAt: null }, {}, {}, {}, {}, {}] });
  expect(readProgress([start(at), start(later)])).toMatchObject({ lastAt: later, steps: [{ startedAt: later }, {}, {}, {}, {}, {}] });
});

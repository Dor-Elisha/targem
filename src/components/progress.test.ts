import { expect, it } from "vitest";
import type { RunEvent, RunEventBody } from "@/engine/types";
import { readProgress } from "./progress";

const at = "2026-01-01T00:00:00.000Z";
const events = (...bodies: RunEventBody[]): RunEvent[] => bodies.map((body) => ({ ...body, at }));
const call = (costUsd: number): RunEventBody => ({
  type: "model_call",
  agent: "locate",
  inputTokens: 1,
  cachedTokens: 0,
  outputTokens: 1,
  costUsd,
  ms: 5,
  stopReason: "end_turn",
});

it("starts with every step waiting", () => {
  const { steps, spentUsd } = readProgress([]);
  expect(steps.map((s) => s.status)).toEqual(Array(6).fill("waiting"));
  expect(spentUsd).toBe(0);
});

it("puts calls under the step they belong to and adds up their cost", () => {
  const { steps, spentUsd } = readProgress(
    events(
      { type: "step", step: "locate", status: "started" },
      call(0.1),
      { type: "step", step: "locate", status: "done", summary: "Season 1" },
      { type: "step", step: "analyze", status: "started" },
      call(0.2),
    ),
  );
  expect(steps[0]).toMatchObject({ status: "done", summary: "Season 1", activity: [{ costUsd: 0.1 }] });
  expect(steps[1]).toMatchObject({ status: "working", activity: [{ costUsd: 0.2 }] });
  expect(spentUsd).toBeCloseTo(0.3);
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

import { expect, it } from "vitest";
import { newRun } from "@/engine/new-run";
import { toRunDetails, toVisibleEvent } from "./run-view";

it("keeps costs and people out of what a page receives", () => {
  const run = newRun({ title: "Quiet Harbor", target: { imdb: "tt1000001", season: 1, episode: 1 } }, { startedBy: "guest-id" });
  const call = { type: "model_call", agent: "locate", inputTokens: 1, cachedTokens: 0, outputTokens: 1, costUsd: 0.5, ms: 1, stopReason: "end_turn", at: "" } as const;
  expect(JSON.stringify([toRunDetails(run), toVisibleEvent(call)])).not.toMatch(/usd|guest-id/i);
  expect(toVisibleEvent(call)).toMatchObject({ type: "model_call", inputTokens: 1 });
});

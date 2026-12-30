import { expect, it } from "vitest";
import { fakeUsage } from "@/providers/fake/fakes";
import { testContext } from "@tests/fixtures/context";
import { callModel } from "./call-model";
import { ModelInterrupted, RunStopped } from "./errors";

const request = { system: "Hi", messages: [], maxTokens: 100, effort: "low" as const };

it("counts an answer that broke off", async () => {
  const usage = fakeUsage({ input: 1000, output: 10_000 });
  const { ctx, events } = testContext({ analyze: [new ModelInterrupted("Could not reach the model.", usage)] });
  await expect(callModel(ctx, "analyze", request)).rejects.toMatchObject({ reason: "provider_error" });
  expect(ctx.budget.spentUsd).toBeCloseTo(0.102);
  expect(events).toMatchObject([{ type: "model_call", agent: "analyze", outputTokens: 10_000, stopReason: "interrupted" }]);
});

it("charges nothing when the request never started", async () => {
  const { ctx, events } = testContext({ analyze: [new RunStopped("provider_error", "Rejected")] });
  await expect(callModel(ctx, "analyze", request)).rejects.toThrow("Rejected");
  expect(ctx.budget.spentUsd).toBe(0);
  expect(events).toEqual([]);
});

import { expect, it } from "vitest";
import { fakeUsage } from "@/providers/fakes";
import { testContext } from "@tests/fixtures/context";
import { callModel } from "./call-model";
import { ModelInterrupted, RunStopped } from "./errors";

const params = { max_tokens: 100, messages: [{ role: "user" as const, content: "Hi" }] };

it("counts an answer that broke off", async () => {
  const usage = fakeUsage({ input_tokens: 1000, output_tokens: 10_000 });
  const { ctx, events } = testContext({ analyze: [new ModelInterrupted("Could not reach the Anthropic API.", usage)] });
  await expect(callModel(ctx, "analyze", params)).rejects.toMatchObject({ reason: "provider_error" });
  expect(ctx.budget.spentUsd).toBeCloseTo(0.102);
  expect(events).toMatchObject([{ type: "model_call", agent: "analyze", outputTokens: 10_000, stopReason: "interrupted" }]);
});

it("charges nothing when the request never started", async () => {
  const { ctx, events } = testContext({ analyze: [new RunStopped("provider_error", "Rejected")] });
  await expect(callModel(ctx, "analyze", params)).rejects.toThrow("Rejected");
  expect(ctx.budget.spentUsd).toBe(0);
  expect(events).toEqual([]);
});

import { expect, it } from "vitest";
import { z } from "zod";
import { textReply } from "@/providers/fakes";
import { testContext } from "@tests/fixtures/context";
import { ask } from "./ask";

const schema = z.object({ answer: z.number() });
const options = {
  agent: "analyze" as const,
  system: "Count.",
  content: [{ type: "text" as const, text: "How many?" }],
  schema,
  maxTokens: 1000,
};

it("returns the parsed value and reports the call", async () => {
  const { ctx, model, events } = testContext({ analyze: [textReply({ answer: 4 })] });
  await expect(ask(ctx, options)).resolves.toEqual({ answer: 4 });
  expect(events).toEqual([expect.objectContaining({ type: "model_call", agent: "analyze", outputTokens: 200 })]);
  expect(model.calls[0]?.params.output_config).toMatchObject({ effort: "medium", format: { type: "json_schema" } });
});

it.each([
  ["a cut-off reply", textReply({ answer: 1 }, "max_tokens")],
  ["a schema failure", textReply("", "schema_enforcement_failed")],
  ["invalid JSON", textReply("{")],
  ["the wrong shape", textReply({ answer: "four" })],
])("retries once after %s", async (_, bad) => {
  const { ctx, model } = testContext({ analyze: [bad, textReply({ answer: 4 })] });
  await expect(ask(ctx, options)).resolves.toEqual({ answer: 4 });
  expect(model.calls).toHaveLength(2);
});

it("stops after a second unusable reply and charges both", async () => {
  const { ctx, model } = testContext({ analyze: [textReply("{"), textReply("{")] });
  await expect(ask(ctx, options)).rejects.toMatchObject({ reason: "bad_model_output" });
  expect(model.calls).toHaveLength(2);
  expect(ctx.budget.spentUsd).toBeCloseTo(2 * 0.004);
});

it("tells the model what the check found", async () => {
  const { ctx, model } = testContext({ analyze: [textReply({ answer: 5 }), textReply({ answer: 4 })] });
  const check = (value: { answer: number }) => (value.answer === 4 ? null : "Cue 5 does not exist");
  await expect(ask(ctx, { ...options, check })).resolves.toEqual({ answer: 4 });
  expect(JSON.stringify(model.calls[1]?.params.messages)).toContain("Cue 5 does not exist");
});

it("does not retry a refusal", async () => {
  const { ctx, model } = testContext({ analyze: [textReply("", "refusal")] });
  await expect(ask(ctx, options)).rejects.toMatchObject({ reason: "refused" });
  expect(model.calls).toHaveLength(1);
});

it("does not call the model when the budget is used up", async () => {
  const { ctx, model } = testContext({ analyze: [textReply({ answer: 4 })] }, 0.001);
  await expect(ask(ctx, options)).rejects.toMatchObject({ reason: "budget" });
  expect(model.calls).toHaveLength(0);
});

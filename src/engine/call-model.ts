import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { ModelInterrupted, RunStopped } from "./errors";
import type { AgentContext, ModelParams } from "./ports";
import type { AgentName } from "./types";

export type Effort = "low" | "medium" | "high";

/** The JSON schema the API accepts for a Zod type, limited to the keywords it supports. */
export function apiSchema(schema: z.ZodType): Record<string, unknown> {
  return zodOutputFormat(schema).schema as Record<string, unknown>;
}

/** The single way to reach the model: checks the budget, records the cost and reports the call. */
export async function callModel(
  ctx: AgentContext,
  agent: AgentName,
  params: ModelParams,
): Promise<Anthropic.Message> {
  ctx.budget.reserve(JSON.stringify([params.system, params.tools, params.messages]).length, params.max_tokens);
  const startedAt = Date.now();
  const record = (usage: Anthropic.Usage, stopReason: string) =>
    ctx.emit({
      type: "model_call",
      agent,
      inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0),
      cachedTokens: usage.cache_read_input_tokens ?? 0,
      outputTokens: usage.output_tokens,
      costUsd: ctx.budget.charge(usage),
      ms: Date.now() - startedAt,
      stopReason,
    });

  const reply = await ctx.model.send(agent, params).catch((error: unknown) => {
    if (error instanceof ModelInterrupted) record(error.usage, "interrupted");
    throw error;
  });
  record(reply.usage, reply.stop_reason ?? "unknown");
  if (reply.stop_reason === "refusal") {
    throw new RunStopped("refused", `The model declined to continue at the ${agent} step.`);
  }
  return reply;
}

import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { RunStopped } from "./errors";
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
  const reply = await ctx.model.send(agent, params);
  const cost = ctx.budget.charge(reply.usage);
  ctx.emit({
    type: "model_call",
    agent,
    inputTokens: reply.usage.input_tokens + (reply.usage.cache_creation_input_tokens ?? 0),
    cachedTokens: reply.usage.cache_read_input_tokens ?? 0,
    outputTokens: reply.usage.output_tokens,
    costUsd: cost,
    ms: Date.now() - startedAt,
    stopReason: reply.stop_reason ?? "unknown",
  });
  if (reply.stop_reason === "refusal") {
    throw new RunStopped("refused", `The model declined to continue at the ${agent} step.`);
  }
  return reply;
}

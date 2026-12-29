import { z } from "zod";
import { ModelInterrupted, RunStopped } from "./errors";
import type { ModelReply, ModelRequest, TokenUsage } from "./model";
import type { AgentContext } from "./ports";
import type { AgentName } from "./types";

/** How many characters a request takes, roughly as its API will count them. */
function lengthOf({ system, tools = [], messages }: ModelRequest): number {
  const sent = messages.map((message) => (message.role === "assistant" ? message.reply.native : message));
  const described = tools.map(({ name, description, schema }) => [name, description, z.toJSONSchema(schema)]);
  return JSON.stringify([system, described, sent]).length;
}

/** The single way to reach the model: checks the budget, records the cost and reports the call. */
export async function callModel(ctx: AgentContext, agent: AgentName, request: ModelRequest): Promise<ModelReply> {
  ctx.budget.reserve(lengthOf(request), request.maxTokens);
  const startedAt = Date.now();
  const record = (usage: TokenUsage, stopReason: string) =>
    ctx.emit({
      type: "model_call",
      agent,
      inputTokens: usage.input + usage.cacheWrite,
      cachedTokens: usage.cacheRead,
      outputTokens: usage.output,
      costUsd: ctx.budget.charge(usage),
      ms: Date.now() - startedAt,
      stopReason,
    });

  const reply = await ctx.model.send(agent, request).catch((error: unknown) => {
    if (error instanceof ModelInterrupted) record(error.usage, "interrupted");
    throw error;
  });
  record(reply.usage, reply.finish);
  if (reply.finish === "refused") {
    throw new RunStopped("refused", `The model declined to continue at the ${agent} step.`);
  }
  return reply;
}

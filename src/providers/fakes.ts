import type Anthropic from "@anthropic-ai/sdk";
import type { ModelClient, ModelParams } from "@/engine/ports";
import type { AgentName } from "@/engine/types";

export type FakeReply = Anthropic.Message | Error | ((params: ModelParams) => Anthropic.Message);

export function fakeUsage(values: Partial<Anthropic.Usage> = {}): Anthropic.Usage {
  return {
    input_tokens: 1000,
    output_tokens: 200,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
    ...values,
  } as Anthropic.Usage;
}

function message(content: unknown[], stopReason: Anthropic.StopReason): Anthropic.Message {
  return {
    id: "msg_fake",
    type: "message",
    role: "assistant",
    model: "fake",
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: fakeUsage(),
  } as Anthropic.Message;
}

/** A finished reply. Anything that is not a string is sent as JSON. */
export function textReply(value: unknown, stopReason: Anthropic.StopReason = "end_turn"): Anthropic.Message {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return message([{ type: "text", text, citations: null }], stopReason);
}

/** A reply that asks for one or more tools. */
export function toolReply(
  calls: { name: string; input: unknown }[],
  stopReason: Anthropic.StopReason = "tool_use",
): Anthropic.Message {
  const blocks = calls.map((call, i) => ({ type: "tool_use", id: `toolu_${call.name}_${i}`, ...call }));
  return message(blocks, stopReason);
}

/** Plays back scripted replies, one queue for each agent. */
export class FakeModel implements ModelClient {
  readonly calls: { agent: AgentName; params: ModelParams }[] = [];

  constructor(private readonly script: Partial<Record<AgentName, FakeReply[]>>) {}

  async send(agent: AgentName, params: ModelParams): Promise<Anthropic.Message> {
    this.calls.push({ agent, params: structuredClone(params) });
    const reply = this.script[agent]?.shift();
    if (!reply) throw new Error(`No scripted reply left for ${agent}`);
    if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply(params) : reply;
  }
}

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import type { Finish, ModelClient, ModelMessage, ModelReply, ModelRequest, Prices, TextPart, TokenUsage } from "@/engine/model";
import type { AgentName } from "@/engine/types";
import { failure, type ProviderCompany, type FailureCause } from "./failure";

export const ANTHROPIC = {
  name: "Anthropic",
  keyName: "ANTHROPIC_API_KEY",
  keyPage: "https://platform.claude.com/settings/keys",
  model: "claude-sonnet-5-6",
} as const satisfies ProviderCompany;

const SONNET_PRICES: Prices = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 };

/** The JSON schema the API accepts for a Zod type, limited to the keywords it supports. */
const schemaOf = (schema: z.ZodType) => zodOutputFormat(schema).schema as Anthropic.Tool.InputSchema;

const toBlock = ({ text, endsSharedPrefix }: TextPart): Anthropic.TextBlockParam => ({
  type: "text",
  text,
  ...(endsSharedPrefix && { cache_control: { type: "ephemeral" } }),
});

function toMessage(message: ModelMessage): Anthropic.MessageParam {
  switch (message.role) {
    case "user":
      return { role: "user", content: typeof message.content === "string" ? message.content : message.content.map(toBlock) };
    case "assistant":
      return { role: "assistant", content: message.reply.native as Anthropic.ContentBlock[] };
    case "tools":
      return {
        role: "user",
        content: message.results.map(({ callId, text, isError }) => ({
          type: "tool_result",
          tool_use_id: callId,
          content: text,
          is_error: isError,
        })),
      };
  }
}

function toParams({ system, messages, maxTokens, effort, answer, tools }: ModelRequest) {
  return {
    max_tokens: maxTokens,
    system,
    messages: messages.map(toMessage),
    output_config: { effort, ...(answer && { format: { type: "json_schema" as const, schema: schemaOf(answer) } }) },
    ...(tools && {
      tools: tools.map(({ name, description, schema }) => ({ name, description, strict: true, input_schema: schemaOf(schema) })),
      // The conversation only grows, so each step reads the previous ones from the cache.
      cache_control: { type: "ephemeral" as const },
    }),
  };
}

const FINISH: Partial<Record<Anthropic.StopReason, Finish>> = { end_turn: "done", tool_use: "tools", refusal: "refused" };

const toUsage = (usage: Anthropic.Usage): TokenUsage => ({
  input: usage.input_tokens,
  cacheWrite: usage.cache_creation_input_tokens ?? 0,
  cacheRead: usage.cache_read_input_tokens ?? 0,
  output: usage.output_tokens,
});

function toReply({ content, stop_reason, usage }: Anthropic.Message): ModelReply {
  return {
    text: content.findLast((block) => block.type === "text")?.text ?? "",
    toolCalls: content.flatMap((block) => (block.type === "tool_use" ? [{ id: block.id, name: block.name, input: block.input }] : [])),
    finish: (stop_reason && FINISH[stop_reason]) ?? "cut_off",
    usage: toUsage(usage),
    native: content,
  };
}

function causeOf(error: InstanceType<typeof Anthropic.AnthropicError>): FailureCause {
  if (error instanceof Anthropic.APIUserAbortError) return "timeout";
  if (!(error instanceof Anthropic.APIError) || error.status === undefined) return "connection";
  return /credit balance/i.test(error.message) ? "account" : { status: error.status };
}

/** Output tokens are counted only at the end of an answer. Until then, assume it used all it was allowed. */
function worstCaseUsage({ usage, stop_reason }: Anthropic.Message, maxTokens: number): TokenUsage {
  return stop_reason ? toUsage(usage) : { ...toUsage(usage), output: maxTokens };
}

export class AnthropicModel implements ModelClient {
  readonly prices: Prices | null;

  /** The signal ends a call that would outlast the request it runs in, while there is still time to record it. */
  constructor(
    private readonly client: Anthropic,
    private readonly model: string = ANTHROPIC.model,
    private readonly deadline?: AbortSignal,
  ) {
    this.prices = model === ANTHROPIC.model ? SONNET_PRICES : null;
  }

  async send(_agent: AgentName, request: ModelRequest): Promise<ModelReply> {
    let received: Anthropic.Message | null = null;
    try {
      // Streaming keeps long answers from hitting the request timeout.
      const stream = this.client.messages.stream({ ...toParams(request), model: this.model }, { signal: this.deadline });
      stream.on("streamEvent", (_event, snapshot) => {
        received = snapshot;
      });
      return toReply(await stream.finalMessage());
    } catch (error) {
      if (!(error instanceof Anthropic.AnthropicError)) throw error;
      throw failure(ANTHROPIC, causeOf(error), received ? worstCaseUsage(received, request.maxTokens) : undefined);
    }
  }
}

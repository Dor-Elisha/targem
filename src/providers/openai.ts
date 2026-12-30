import OpenAI from "openai";
import { toResponseInputItems } from "openai/lib/responses/ResponseInputItems";
import type { Finish, ModelClient, ModelMessage, ModelReply, ModelRequest, TokenUsage } from "@/engine/model";
import type { AgentName } from "@/engine/types";
import { failure, type ProviderCompany, type FailureCause } from "./failure";
import { jsonSchemaOf, parseArguments } from "./json-schema";

type Response = OpenAI.Responses.Response;
type InputItem = OpenAI.Responses.ResponseInputItem;

export const OPENAI = {
  name: "OpenAI",
  keyName: "OPENAI_API_KEY",
  keyPage: "https://platform.openai.com/api-keys",
  model: "gpt-6.2-sol",
} as const satisfies ProviderCompany;

/** Reasoning counts as output, so a small limit could end an answer before its first word. */
const MIN_OUTPUT_TOKENS = 32_000;

function toItems(message: ModelMessage): InputItem[] {
  switch (message.role) {
    case "user": {
      const { content } = message;
      return [
        { role: "user", content: typeof content === "string" ? content : content.map(({ text }) => ({ type: "input_text", text })) },
      ];
    }
    case "assistant":
      return message.reply.native as InputItem[];
    case "tools":
      return message.results.map(({ callId, text, isError }) => ({
        type: "function_call_output",
        call_id: callId,
        output: isError ? `Error: ${text}` : text,
      }));
  }
}

function toParams({ system, messages, maxTokens, effort, answer, tools }: ModelRequest) {
  return {
    instructions: system,
    input: messages.flatMap(toItems),
    max_output_tokens: Math.max(maxTokens, MIN_OUTPUT_TOKENS),
    reasoning: { effort },
    // The conversation is kept here and sent again each time, so OpenAI does not have to store it.
    store: false,
    ...(answer && { text: { format: { type: "json_schema" as const, name: "answer", strict: true, schema: jsonSchemaOf(answer) } } }),
    ...(tools && {
      tools: tools.map(({ name, description, schema }) => ({
        type: "function" as const,
        name,
        description,
        strict: true,
        parameters: jsonSchemaOf(schema),
      })),
    }),
  };
}

function finishOf({ status, incomplete_details, output }: Response): Finish {
  const isRefusal = output.some((item) => item.type === "message" && item.content.some((part) => part.type === "refusal"));
  if (isRefusal || incomplete_details?.reason === "content_filter") return "refused";
  if (status !== "completed") return "cut_off";
  return output.some((item) => item.type === "function_call") ? "tools" : "done";
}

function toUsage(usage: Response["usage"]): TokenUsage {
  const cacheRead = usage?.input_tokens_details.cached_tokens ?? 0;
  return { input: (usage?.input_tokens ?? 0) - cacheRead, cacheWrite: 0, cacheRead, output: usage?.output_tokens ?? 0 };
}

function toReply(response: Response): ModelReply {
  const { output, usage } = response;
  return {
    text: output
      .flatMap((item) => (item.type === "message" ? item.content : []))
      .map((part) => (part.type === "output_text" ? part.text : ""))
      .join(""),
    toolCalls: output.flatMap((item) =>
      item.type === "function_call" ? [{ id: item.call_id, name: item.name, input: parseArguments(item.arguments) }] : [],
    ),
    finish: finishOf(response),
    usage: toUsage(usage),
    native: toResponseInputItems(output),
  };
}

function causeOf(error: InstanceType<typeof OpenAI.OpenAIError>): FailureCause {
  if (error instanceof OpenAI.APIUserAbortError) return "timeout";
  if (!(error instanceof OpenAI.APIError) || error.status === undefined) return "connection";
  return error.code === "insufficient_quota" ? "account" : { status: error.status };
}

export class OpenAIModel implements ModelClient {
  readonly prices = null;

  constructor(
    private readonly client: OpenAI,
    private readonly model: string = OPENAI.model,
    private readonly deadline?: AbortSignal,
  ) {}

  async send(_agent: AgentName, request: ModelRequest): Promise<ModelReply> {
    const response = await this.receive(request).catch((error: unknown) => {
      if (!(error instanceof OpenAI.OpenAIError)) throw error;
      throw failure(OPENAI, causeOf(error));
    });
    if (!response) throw failure(OPENAI, this.deadline?.aborted ? "timeout" : "connection");
    if (response.status === "failed") throw failure(OPENAI, { status: 500 }, toUsage(response.usage));
    return toReply(response);
  }

  /** Streaming keeps long answers from hitting a timeout. Only the last event matters, and it holds the whole answer. */
  private async receive(request: ModelRequest): Promise<Response | null> {
    const params = { ...toParams(request), model: this.model, stream: true as const };
    const events = await this.client.responses.create(params, { signal: this.deadline });
    let last: Response | null = null;
    for await (const event of events) {
      if (event.type === "response.completed" || event.type === "response.incomplete" || event.type === "response.failed") {
        last = event.response;
      }
    }
    return last;
  }
}

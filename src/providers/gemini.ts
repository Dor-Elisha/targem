import type { GoogleGenAI, Interactions } from "@google/genai";
import type { Finish, ModelClient, ModelMessage, ModelReply, ModelRequest, TokenUsage } from "@/engine/model";
import type { AgentName } from "@/engine/types";
import { failure, type ProviderCompany, type FailureCause } from "./failure";
import { jsonSchemaOf, parseArguments } from "./json-schema";

type Step = Interactions.Step;

export const GEMINI = {
  name: "Gemini",
  keyName: "GEMINI_API_KEY",
  keyPage: "https://aistudio.google.com/apikey",
  model: "gemini-helium",
} as const satisfies ProviderCompany;

/** Reasoning counts as output, so a small limit could end an answer before its first word. */
const MIN_OUTPUT_TOKENS = 32_000;
/** The most that one request may return. */
const MAX_OUTPUT_TOKENS = 65_536;

type Outcome = { finish: Finish } | { cause: FailureCause };

const FINISH: Record<string, Finish> = { completed: "done", requires_action: "tools", incomplete: "cut_off" };
/** Codes that arrive after an answer began. Any other one means that the API itself failed. */
const ERRORS: Record<string, Outcome> = {
  safety: { finish: "refused" },
  recitation: { finish: "refused" },
  language: { finish: "refused" },
  prohibited_content: { finish: "refused" },
  spii: { finish: "refused" },
  blocklist: { finish: "refused" },
  content_blocked: { finish: "refused" },
  malformed_function_call: { finish: "cut_off" },
  malformed_tool_call: { finish: "cut_off" },
  unexpected_tool_call: { finish: "cut_off" },
  too_many_tool_calls: { finish: "cut_off" },
  payment_required: { cause: "account" },
  rate_limit_exceeded: { cause: { status: 429 } },
  quota_exceeded: { cause: { status: 429 } },
  too_many_requests: { cause: { status: 429 } },
};

function toSteps(message: ModelMessage): Step[] {
  switch (message.role) {
    case "user": {
      const { content } = message;
      const texts = typeof content === "string" ? [content] : content.map(({ text }) => text);
      return [{ type: "user_input", content: texts.map((text) => ({ type: "text", text })) }];
    }
    case "assistant":
      return message.reply.native as Step[];
    case "tools":
      return message.results.map(({ callId, name, text, isError }) => ({
        type: "function_result",
        call_id: callId,
        name,
        result: [{ type: "text", text }],
        is_error: isError,
      }));
  }
}

function toParams({ system, messages, maxTokens, effort, answer, tools }: ModelRequest) {
  return {
    system_instruction: system,
    input: messages.flatMap(toSteps),
    generation_config: {
      max_output_tokens: Math.min(Math.max(maxTokens, MIN_OUTPUT_TOKENS), MAX_OUTPUT_TOKENS),
      thinking_level: effort,
    },
    // The conversation is kept here and sent again each time, so Google does not have to store it.
    store: false,
    ...(answer && { response_format: { type: "text" as const, mime_type: "application/json" as const, schema: jsonSchemaOf(answer) } }),
    ...(tools && {
      tools: tools.map(({ name, description, schema }) => ({
        type: "function" as const,
        name,
        description,
        parameters: jsonSchemaOf(schema),
      })),
    }),
  };
}

/** Puts one step together from the pieces it arrives in. */
class StepBuilder {
  private text = "";
  private args = "";
  private signature: string | undefined;

  constructor(private readonly start: Step) {}

  add(delta: Interactions.StepDelta["delta"]): void {
    if (delta.type === "text") this.text += delta.text;
    if (delta.type === "arguments_delta") this.args += delta.arguments ?? "";
    if (delta.type === "thought_signature") this.signature = delta.signature;
  }

  build(): Step {
    const step = { ...this.start, ...(this.signature && { signature: this.signature }) } as Step;
    if (step.type === "model_output" && this.text) return { ...step, content: [...(step.content ?? []), { type: "text", text: this.text }] };
    if (step.type === "function_call" && this.args) {
      return { ...step, arguments: parseArguments(this.args) as Record<string, unknown> };
    }
    return step;
  }
}

/** Reasoning is reported apart from the answer, but both are output. */
function toUsage(usage: Interactions.Usage | undefined): TokenUsage {
  const cacheRead = usage?.total_cached_tokens ?? 0;
  return {
    input: (usage?.total_input_tokens ?? 0) - cacheRead,
    cacheWrite: 0,
    cacheRead,
    output: (usage?.total_output_tokens ?? 0) + (usage?.total_thought_tokens ?? 0),
  };
}

type Received = { steps: Step[]; status: string | null; usage: Interactions.Usage | undefined; errorCode: string | null };

function outcomeOf({ status, errorCode }: Received): Outcome {
  if (errorCode !== null) return ERRORS[errorCode] ?? { cause: { status: 500 } };
  if (status === null) return { cause: "connection" };
  const finish = FINISH[status];
  return finish ? { finish } : { cause: { status: 500 } };
}

function toReply({ steps, usage }: Received, finish: Finish): ModelReply {
  return {
    text: steps
      .flatMap((step) => (step.type === "model_output" ? (step.content ?? []) : []))
      .map((part) => (part.type === "text" ? part.text : ""))
      .join(""),
    toolCalls: steps.flatMap((step) =>
      step.type === "function_call" ? [{ id: step.id, name: step.name, input: step.arguments }] : [],
    ),
    finish,
    usage: toUsage(usage),
    native: steps,
  };
}

/**
 * The library's own policy also retries a call that our deadline ended, and keeps it alive long after. Leaving connection
 * errors out of the retries prevents that.
 */
const RETRIES = { strategy: "attempt-count-backoff", maxRetries: 2, retryConnectionErrors: false } as const;

/** The library does not export the errors it throws, so they are told apart by what they hold. */
function causeOf(error: Error): FailureCause {
  const status = "status" in error ? error.status : undefined;
  if (typeof status !== "number") return "connection";
  // A wrong key is answered with a 400, and only the body tells it from a bad request.
  const body = "body" in error && typeof error.body === "string" ? error.body : "";
  return body.includes("API_KEY_INVALID") ? "key" : { status };
}

export class GeminiModel implements ModelClient {
  readonly prices = null;

  constructor(
    private readonly client: Pick<GoogleGenAI, "interactions">,
    private readonly model: string = GEMINI.model,
    private readonly deadline?: AbortSignal,
  ) {}

  async send(_agent: AgentName, request: ModelRequest): Promise<ModelReply> {
    const received = await this.receive(request).catch((error: unknown) => {
      if (!(error instanceof Error)) throw error;
      throw failure(GEMINI, this.deadline?.aborted ? "timeout" : causeOf(error));
    });
    // A stream that our deadline ended may simply stop, without an error.
    const outcome = received.status === null && this.deadline?.aborted ? { cause: "timeout" as const } : outcomeOf(received);
    if ("cause" in outcome) throw failure(GEMINI, outcome.cause, received.usage && toUsage(received.usage));
    return toReply(received, outcome.finish);
  }

  /** Streaming keeps long answers from hitting a timeout. */
  private async receive(request: ModelRequest): Promise<Received> {
    const params = { ...toParams(request), model: this.model, stream: true as const };
    const events = await this.client.interactions.create(params, { signal: this.deadline, retries: RETRIES });
    const steps = new Map<number, StepBuilder>();
    const received: Received = { steps: [], status: null, usage: undefined, errorCode: null };
    for await (const event of events) {
      switch (event.event_type) {
        case "step.start":
          steps.set(event.index, new StepBuilder(event.step));
          break;
        case "step.delta":
          steps.get(event.index)?.add(event.delta);
          break;
        case "interaction.completed":
          received.status = event.interaction.status;
          received.usage = event.interaction.usage;
          break;
        case "error":
          received.errorCode = event.error?.code ?? "unknown";
      }
    }
    return { ...received, steps: [...steps.values()].map((step) => step.build()) };
  }
}

import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ModelClient, ModelRequest } from "@/engine/model";
import { AnthropicModel } from "./anthropic";
import { GeminiModel } from "./gemini";
import { OpenAIModel } from "./openai";

// The agents must behave the same with every company, so all of them pass the same tests, each over its own wire format.

type Json = Record<string, unknown>;
type Sent = { url: string; body: Json };

let respond: () => Response | Promise<Response>;
let sent: Sent[];

beforeEach(() => {
  sent = [];
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const http = new Request(input, init);
    sent.push({ url: http.url, body: (await http.clone().json()) as Json });
    if (http.signal.aborted) throw http.signal.reason;
    return Promise.race([
      respond(),
      new Promise<never>((_, reject) => http.signal.addEventListener("abort", () => reject(http.signal.reason))),
    ]);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const eventStream = (events: Json[], typeKey = "type") =>
  new Response(events.map((event) => `event: ${String(event[typeKey])}\ndata: ${JSON.stringify(event)}\n\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  });

type Call = { id: string; name: string; input: Json };
type Provider = {
  name: string;
  keyName: string;
  create: (deadline?: AbortSignal) => ModelClient;
  answer: (text: string) => Response;
  /** Reasoning, then the calls. */
  tools: (calls: Call[]) => Response;
  cutOff: () => Response;
  refused: () => Response;
  /** What the second request must repeat of the first answer, unchanged. */
  replayed: (calls: Call[]) => unknown[];
  history: (body: Json) => unknown;
  results: (calls: { id: string; name: string; text: string; isError: boolean }[]) => unknown[];
};

const anthropicStream = (blocks: Json[], stopReason: string) =>
  eventStream([
    {
      type: "message_start",
      message: { id: "m", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 40, cache_read_input_tokens: 60, output_tokens: 1 } },
    },
    ...blocks.flatMap((block, index) => [
      { type: "content_block_start", index, content_block: block.type === "tool_use" ? { ...block, input: {} } : block },
      ...(block.type === "tool_use"
        ? [{ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } }]
        : []),
      { type: "content_block_stop", index },
    ]),
    { type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 7 } },
    { type: "message_stop" },
  ]);
const anthropicCalls = (calls: Call[]) => [
  { type: "thinking", thinking: "", signature: "sealed" },
  ...calls.map((call) => ({ type: "tool_use", ...call })),
];

const openaiStream = (output: Json[], status = "completed", more: Json = {}) =>
  eventStream([
    { type: "response.created", response: { id: "r", output: [] } },
    {
      type: `response.${status}`,
      response: {
        id: "r",
        status,
        output,
        usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 60 }, output_tokens: 7, output_tokens_details: { reasoning_tokens: 3 }, total_tokens: 107 },
        ...more,
      },
    },
  ]);
const openaiMessage = (part: Json) => ({ type: "message", id: "msg", role: "assistant", status: "completed", content: [part] });
const openaiCalls = (calls: Call[]) => [
  { type: "reasoning", id: "rs", summary: [], encrypted_content: "sealed" },
  ...calls.map(({ id, name, input }) => ({ type: "function_call", id: `fc_${id}`, call_id: id, name, arguments: JSON.stringify(input), status: "completed" })),
];

const geminiStream = (events: Json[], status = "completed") =>
  eventStream(
    [
      { event_type: "interaction.created", interaction: { id: "i", status: "in_progress" } },
      ...events,
      {
        event_type: "interaction.completed",
        interaction: { id: "i", status, usage: { total_input_tokens: 100, total_cached_tokens: 60, total_output_tokens: 4, total_thought_tokens: 3 } },
      },
    ],
    "event_type",
  );
const geminiStep = (index: number, step: Json, deltas: Json[]) => [
  { event_type: "step.start", index, step },
  ...deltas.map((delta) => ({ event_type: "step.delta", index, delta })),
  { event_type: "step.stop", index },
];
const geminiText = (text: string) =>
  geminiStep(0, { type: "model_output" }, [{ type: "text", text: text.slice(0, 4) }, { type: "text", text: text.slice(4) }]);

const providers: Provider[] = [
  {
    name: "Anthropic",
    keyName: "ANTHROPIC_API_KEY",
    create: (deadline) => new AnthropicModel(new Anthropic({ apiKey: "secret-key", maxRetries: 0 }), undefined, deadline),
    answer: (text) => anthropicStream([{ type: "text", text }], "end_turn"),
    tools: (calls) => anthropicStream(anthropicCalls(calls), "tool_use"),
    cutOff: () => anthropicStream([{ type: "text", text: "{" }], "max_tokens"),
    refused: () => anthropicStream([], "refusal"),
    replayed: (calls) => [{ role: "assistant", content: anthropicCalls(calls) }],
    history: (body) => body.messages,
    results: (calls) => [
      { role: "user", content: calls.map(({ id, text, isError }) => ({ type: "tool_result", tool_use_id: id, content: text, is_error: isError })) },
    ],
  },
  {
    name: "OpenAI",
    keyName: "OPENAI_API_KEY",
    create: (deadline) => new OpenAIModel(new OpenAI({ apiKey: "secret-key", maxRetries: 0 }), undefined, deadline),
    answer: (text) => openaiStream([openaiMessage({ type: "output_text", text, annotations: [] })]),
    tools: (calls) => openaiStream(openaiCalls(calls)),
    cutOff: () =>
      openaiStream([openaiMessage({ type: "output_text", text: "{", annotations: [] })], "incomplete", {
        incomplete_details: { reason: "max_output_tokens" },
      }),
    refused: () => openaiStream([openaiMessage({ type: "refusal", refusal: "No" })]),
    replayed: (calls) => openaiCalls(calls).map((item) => expect.objectContaining(item)),
    history: (body) => body.input,
    results: (calls) =>
      calls.map(({ id, text, isError }) => ({ type: "function_call_output", call_id: id, output: isError ? `Error: ${text}` : text })),
  },
  {
    name: "Gemini",
    keyName: "GEMINI_API_KEY",
    create: (deadline) =>
      new GeminiModel(new GoogleGenAI({ apiKey: "secret-key" }), undefined, deadline),
    answer: (text) => geminiStream(geminiText(text)),
    tools: (calls) =>
      geminiStream(
        [
          ...geminiStep(0, { type: "thought" }, [{ type: "thought_signature", signature: "sealed" }]),
          ...calls.flatMap(({ input, ...call }, i) => {
            const json = JSON.stringify(input);
            return geminiStep(i + 1, { type: "function_call", ...call, arguments: {} }, [
              { type: "arguments_delta", arguments: json.slice(0, 3) },
              { type: "arguments_delta", arguments: json.slice(3) },
            ]);
          }),
        ],
        "requires_action",
      ),
    cutOff: () => geminiStream(geminiText("{"), "incomplete"),
    refused: () => geminiStream([{ event_type: "error", error: { code: "prohibited_content", message: "No" } }], "failed"),
    replayed: (calls) => [
      { type: "thought", signature: "sealed" },
      ...calls.map(({ input, ...call }) => ({ type: "function_call", ...call, arguments: input })),
    ],
    history: (body) => body.input,
    results: (calls) =>
      calls.map(({ id, name, text, isError }) => ({ type: "function_result", call_id: id, name, result: [{ type: "text", text }], is_error: isError })),
  },
];

const request: ModelRequest = {
  system: "Translate.",
  messages: [{ role: "user", content: [{ type: "text", text: "Glossary", endsSharedPrefix: true }, { type: "text", text: "Scene 1" }] }],
  maxTokens: 96_000,
  effort: "medium",
};
const answer = z.object({ cue: z.number().int(), note: z.string().nullable().describe("What is unclear") });
/** Lets a library that retries do it at once. */
const SOON = { "retry-after-ms": "1" };
const calls: Call[] = [
  { id: "a", name: "search", input: { title: "harbor" } },
  { id: "b", name: "search", input: { title: "tide" } },
];

/** Every object in a schema must list all of its fields and allow no others, or a strict API rejects it. */
function expectStrict(schema: unknown): void {
  if (Array.isArray(schema)) return schema.forEach(expectStrict);
  if (typeof schema !== "object" || schema === null) return;
  const { type, properties, required, additionalProperties } = schema as Json;
  if (type === "object") {
    expect(additionalProperties).toBe(false);
    expect(required).toEqual(Object.keys(properties as Json));
  }
  Object.values(schema).forEach(expectStrict);
}

describe.each(providers)("$name", (provider) => {
  it("returns a structured answer and counts its tokens once", async () => {
    respond = () => provider.answer('{"cue":1,"note":null}');
    const reply = await provider.create().send("translate", { ...request, answer });
    expect(reply).toMatchObject({
      text: '{"cue":1,"note":null}',
      toolCalls: [],
      finish: "done",
      usage: { input: 40, cacheWrite: 0, cacheRead: 60, output: 7 },
    });
    const body = JSON.stringify(sent[0]?.body);
    for (const part of ["Translate.", "Glossary", "Scene 1", "medium", "What is unclear"]) expect(body).toContain(part);
    expect(body).not.toContain("endsSharedPrefix");
  });

  it("asks for strict schemas", async () => {
    respond = () => provider.answer("{}");
    const tools = [{ name: "search", description: "Searches", schema: z.object({ title: z.string() }) }];
    await provider.create().send("locate", { ...request, answer, tools });
    const body = sent[0]?.body as Json;
    expectStrict([body.output_config, body.text, body.response_format, body.tools]);
    if (provider.name !== "Anthropic") expect(JSON.stringify(body)).not.toMatch(/\$schema|9007199254740991/);
  });

  it("runs several tools at once and continues the same conversation", async () => {
    respond = () => provider.tools(calls);
    const model = provider.create();
    const reply = await model.send("locate", request);
    expect(reply).toMatchObject({ finish: "tools", toolCalls: calls });

    respond = () => provider.answer("ok");
    const outcomes = [{ text: "found harbor", isError: false }, { text: "offline", isError: true }];
    const results = calls.map(({ id, name }, i) => ({ id, name, ...outcomes[i]! }));
    await model.send("locate", {
      ...request,
      messages: [
        ...request.messages,
        { role: "assistant", reply },
        { role: "tools", results: results.map(({ id, ...result }) => ({ callId: id, ...result })) },
      ],
    });
    const [first, second] = sent.map(({ body }) => provider.history(body) as unknown[]);
    expect(second).toEqual([...first!, ...provider.replayed(calls), ...provider.results(results)]);
  });

  it("tells an answer that was cut off from a refusal", async () => {
    respond = provider.cutOff;
    await expect(provider.create().send("review", request)).resolves.toMatchObject({ finish: "cut_off" });
    respond = provider.refused;
    await expect(provider.create().send("review", request)).resolves.toMatchObject({ finish: "refused" });
  });

  it.each([
    [401, `The ${provider.name} API key was rejected. Check ${provider.keyName}.`],
    [403, `The ${provider.name} API key may not use this model.`],
    [404, `The ${provider.name} API does not offer this model. Check TARGEM_MODEL.`],
    [429, `The ${provider.name} API is rate limited. Try again in a few minutes.`],
    [503, `The ${provider.name} API is not available right now. Try again later.`],
  ])("explains a %i without repeating what the API wrote", async (status, message) => {
    respond = () => Response.json({ error: { type: "error", code: "error", message: "secret-key leaked" } }, { status, headers: SOON });
    await expect(provider.create().send("review", request)).rejects.toMatchObject({ reason: status < 429 ? "account" : "provider_error", message });
    expect(vi.mocked(console.error).mock.calls.join()).not.toContain("secret");
  });

  it("explains a lost connection", async () => {
    respond = () => Promise.reject(new TypeError("fetch failed"));
    await expect(provider.create().send("review", request)).rejects.toMatchObject({
      reason: "provider_error",
      message: `Could not reach the ${provider.name} API.`,
    });
  });

  it("does not take half an answer for a whole one", async () => {
    respond = async () => {
      const text = await provider.answer("half").text();
      const events = text.trim().split("\n\n");
      return new Response(`${events.slice(0, 1).join("\n\n")}\n\n`, { headers: { "content-type": "text/event-stream" } });
    };
    await expect(provider.create().send("review", request)).rejects.toMatchObject({ reason: "provider_error" });
  });

  it("gives up at the deadline", async () => {
    respond = () => new Promise(() => undefined);
    await expect(provider.create(AbortSignal.timeout(20)).send("analyze", request)).rejects.toMatchObject({
      reason: "provider_error",
      message: "This step took too long. Resume to try again.",
    });
  });
});

it.each(providers)("$name gives up at the deadline in the middle of an answer", async ({ answer, create }) => {
  const deadline = AbortSignal.timeout(20);
  respond = async () => {
    const [first] = (await answer("half").text()).split("\n\n");
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`${first}\n\n`));
        deadline.addEventListener("abort", () => controller.error(deadline.reason));
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  };
  await expect(create(deadline).send("analyze", request)).rejects.toMatchObject({
    message: "This step took too long. Resume to try again.",
  });
});

it("does not let OpenAI or Google store the conversation", async () => {
  for (const provider of providers.slice(1)) {
    respond = () => provider.answer("ok");
    await provider.create().send("review", request);
    expect(sent.at(-1)?.body.store).toBe(false);
  }
});

it("asks each API for no more output than it allows, and leaves room for reasoning", async () => {
  const [, openai, gemini] = providers;
  for (const maxTokens of [8_000, 96_000]) {
    respond = () => openai!.answer("ok");
    await openai!.create().send("review", { ...request, maxTokens });
    respond = () => gemini!.answer("ok");
    await gemini!.create().send("review", { ...request, maxTokens });
  }
  const limits = sent.map(({ body }) => body.max_output_tokens ?? (body.generation_config as Json).max_output_tokens);
  expect(limits).toEqual([32_000, 32_000, 96_000, 65_536]);
});

it("recognises an account without credit, and a Gemini key that is answered with a 400", async () => {
  const [, openai, gemini] = providers;
  respond = () => Response.json({ error: { code: "insufficient_quota", message: "" } }, { status: 429 });
  await expect(openai!.create().send("review", request)).rejects.toThrow("The OpenAI account needs attention");
  respond = () => Response.json({ error: { code: "payment_required", message: "" } }, { status: 402 });
  await expect(gemini!.create().send("review", request)).rejects.toThrow("The Gemini account needs attention");
  const error = { code: 400, message: "API key not valid.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] };
  respond = () => Response.json([{ error }], { status: 400 });
  await expect(gemini!.create().send("review", request)).rejects.toThrow("The Gemini API key was rejected");
});

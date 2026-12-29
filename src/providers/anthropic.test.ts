import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { ANTHROPIC, AnthropicModel } from "./anthropic";

const request = { system: "", messages: [{ role: "user" as const, content: "Hi" }], maxTokens: 100, effort: "low" as const };
const MODEL = "claude-sonnet-5-6";

function clientReplying(status: number, body: unknown) {
  const bodies: unknown[] = [];
  const client = new Anthropic({
    apiKey: "secret-key",
    maxRetries: 0,
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    },
  });
  return { client, bodies };
}

it("asks for the default model, as a stream", async () => {
  const { client, bodies } = clientReplying(401, {});
  await new AnthropicModel(client).send("review", request).catch(() => undefined);
  expect(ANTHROPIC.model).toBe(MODEL);
  expect(bodies[0]).toMatchObject({ model: MODEL, stream: true, max_tokens: 100 });
});

it.each([
  [401, "authentication_error", "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY."],
  [429, "rate_limit_error", "The Anthropic API is rate limited. Try again in a few minutes."],
  [529, "overloaded_error", "The Anthropic API is not available right now. Try again later."],
])("explains a %i without leaking the response", async (status, type, message) => {
  const { client } = clientReplying(status, { type: "error", error: { type, message: "secret-key leaked" } });
  await expect(new AnthropicModel(client).send("review", request)).rejects.toMatchObject({
    reason: type === "authentication_error" ? "account" : "provider_error",
    message,
  });
});

it("recognises an account without credit", async () => {
  const body = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } };
  const { client } = clientReplying(400, body);
  await expect(new AnthropicModel(client).send("review", request)).rejects.toMatchObject({
    message: "The Anthropic account needs attention before more can be translated.",
  });
});

const overloaded = { type: "error", error: { type: "overloaded_error", message: "Overloaded" } };
const started = {
  type: "message_start",
  message: { id: "m", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 40, output_tokens: 1 } },
};
const ended = { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 7 } };

/** The API reports output tokens only at the end, so before that the most it could cost is assumed. */
it.each([
  ["before its end", [started, overloaded], 100],
  ["after the final count", [started, ended, overloaded], 7],
])("reports what an answer that broke off %s may have cost", async (_, events, outputTokens) => {
  const stream = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join("");
  const client = new Anthropic({
    apiKey: "secret-key",
    maxRetries: 0,
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  });
  await expect(new AnthropicModel(client).send("review", request)).rejects.toMatchObject({
    name: "ModelInterrupted",
    reason: "provider_error",
    usage: { input: 40, output: outputTokens },
  });
});

it("gives up at the deadline, before the server would cut it off", async () => {
  const client = new Anthropic({
    apiKey: "secret-key",
    maxRetries: 0,
    fetch: (_url, init) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")))),
  });
  const model = new AnthropicModel(client, MODEL, AbortSignal.timeout(20));
  await expect(model.send("analyze", request)).rejects.toMatchObject({
    reason: "provider_error",
    message: "This step took too long. Resume to try again.",
  });
});

it("knows the prices of the default model only, since a cap depends on them", () => {
  const { client } = clientReplying(200, {});
  expect(new AnthropicModel(client).prices).toEqual({ input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 });
  expect(new AnthropicModel(client, "claude-other").prices).toBeNull();
});

import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { AnthropicModel, MODEL } from "./anthropic";

const params = { max_tokens: 100, messages: [{ role: "user" as const, content: "Hi" }] };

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

it("always asks for the same model, as a stream", async () => {
  const { client, bodies } = clientReplying(401, {});
  await new AnthropicModel(client).send("review", params).catch(() => undefined);
  expect(MODEL).toBe("claude-sonnet-5-6");
  expect(bodies[0]).toMatchObject({ model: MODEL, stream: true, max_tokens: 100 });
});

it.each([
  [401, "authentication_error", "The Anthropic API key was rejected."],
  [429, "rate_limit_error", "The Anthropic API is rate limited. Try again in a few minutes."],
  [529, "overloaded_error", "The Anthropic API is not available right now. Try again later."],
])("explains a %i without leaking the response", async (status, type, message) => {
  const { client } = clientReplying(status, { type: "error", error: { type, message: "secret-key leaked" } });
  await expect(new AnthropicModel(client).send("review", params)).rejects.toMatchObject({
    reason: "provider_error",
    message,
  });
});

it("recognises an account without credit", async () => {
  const body = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } };
  const { client } = clientReplying(400, body);
  await expect(new AnthropicModel(client).send("review", params)).rejects.toMatchObject({
    message: "The Anthropic account has no credit left.",
  });
});

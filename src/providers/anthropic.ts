import Anthropic from "@anthropic-ai/sdk";
import { RunStopped } from "@/engine/errors";
import type { ModelClient, ModelParams } from "@/engine/ports";
import type { AgentName } from "@/engine/types";

export const MODEL = "claude-sonnet-5-6";

function explain(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return "The Anthropic API key was rejected.";
  if (error instanceof Anthropic.PermissionDeniedError) return "The Anthropic API key may not use this model.";
  if (error instanceof Anthropic.RateLimitError) {
    return "The Anthropic API is rate limited. Try again in a few minutes.";
  }
  if (error instanceof Anthropic.InternalServerError) {
    return "The Anthropic API is not available right now. Try again later.";
  }
  if (error instanceof Anthropic.APIConnectionError) return "Could not reach the Anthropic API.";
  if (error instanceof Anthropic.APIError) {
    return /credit balance/i.test(error.message)
      ? "The Anthropic account has no credit left."
      : `The Anthropic API rejected the request (${error.status ?? "no status"}).`;
  }
  return "The connection to the Anthropic API failed, or no API key is set up.";
}

export class AnthropicModel implements ModelClient {
  constructor(private readonly client: Anthropic) {}

  async send(_agent: AgentName, params: ModelParams): Promise<Anthropic.Message> {
    try {
      // Streaming keeps long answers from hitting the request timeout.
      return await this.client.messages.stream({ ...params, model: MODEL }).finalMessage();
    } catch (error) {
      if (!(error instanceof Anthropic.AnthropicError)) throw error;
      console.error("Anthropic request failed:", error.name);
      throw new RunStopped("provider_error", explain(error));
    }
  }
}

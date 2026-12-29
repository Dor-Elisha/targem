import Anthropic from "@anthropic-ai/sdk";
import { ModelInterrupted, RunStopped } from "@/engine/errors";
import type { ModelClient, ModelParams } from "@/engine/ports";
import type { AgentName } from "@/engine/types";

export const MODEL = "claude-sonnet-5-6";

function explain(error: unknown): string {
  if (error instanceof Anthropic.APIUserAbortError) return "This step took too long. Resume to try again.";
  if (error instanceof Anthropic.AuthenticationError) return "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.";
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
      ? "The Anthropic account needs attention before more can be translated."
      : `The Anthropic API rejected the request (${error.status ?? "no status"}).`;
  }
  return "The connection to the Anthropic API failed, or no API key is set up.";
}

/** Output tokens are counted only at the end of an answer. Until then, assume it used all it was allowed. */
function worstCaseUsage({ usage, stop_reason }: Anthropic.Message, maxTokens: number): Anthropic.Usage {
  return stop_reason ? usage : { ...usage, output_tokens: maxTokens };
}

export class AnthropicModel implements ModelClient {
  /** The signal ends a call that would outlast the request it runs in, while there is still time to record it. */
  constructor(
    private readonly client: Anthropic,
    private readonly deadline?: AbortSignal,
  ) {}

  async send(_agent: AgentName, params: ModelParams): Promise<Anthropic.Message> {
    let received: Anthropic.Message | null = null;
    try {
      // Streaming keeps long answers from hitting the request timeout.
      const stream = this.client.messages.stream({ ...params, model: MODEL }, { signal: this.deadline });
      stream.on("streamEvent", (_event, snapshot) => {
        received = snapshot;
      });
      return await stream.finalMessage();
    } catch (error) {
      if (!(error instanceof Anthropic.AnthropicError)) throw error;
      console.error("Anthropic request failed:", error.name);
      if (received) throw new ModelInterrupted(explain(error), worstCaseUsage(received, params.max_tokens));
      throw new RunStopped("provider_error", explain(error));
    }
  }
}

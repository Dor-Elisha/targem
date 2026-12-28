import type Anthropic from "@anthropic-ai/sdk";
import type { Budget } from "./budget";
import type { AgentName, RunEventBody } from "./types";

export type ModelParams = Omit<Anthropic.MessageCreateParamsNonStreaming, "model" | "stream">;

export interface ModelClient {
  send(agent: AgentName, params: ModelParams): Promise<Anthropic.Message>;
}

/** What every agent needs to work: a model, a spending limit and somewhere to report. */
export type AgentContext = {
  model: ModelClient;
  budget: Budget;
  emit: (event: RunEventBody) => void;
};

import type { z } from "zod";
import type { AgentName } from "./types";

// What the agents say to a model and hear back. Each company's API is translated to this in src/providers.

export type Effort = "low" | "medium" | "high";

export type TextPart = {
  type: "text";
  text: string;
  /** Later requests start with the same text up to here, so it is worth caching. */
  endsSharedPrefix?: true;
};
export type ToolCall = { id: string; name: string; input: unknown };
export type ToolResult = { callId: string; name: string; text: string; isError: boolean };

export type ModelMessage =
  | { role: "user"; content: string | TextPart[] }
  | { role: "assistant"; reply: ModelReply }
  | { role: "tools"; results: ToolResult[] };

/** The text parts of a message from the user. */
export function partsOf(message: ModelMessage | undefined): TextPart[] {
  if (message?.role !== "user") return [];
  return typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content;
}

export type ToolSpec = { name: string; description: string; schema: z.ZodType };

export type ModelRequest = {
  system: string;
  messages: ModelMessage[];
  maxTokens: number;
  effort: Effort;
  /** The shape of the answer, when it must be JSON. */
  answer?: z.ZodType;
  tools?: ToolSpec[];
};

/** `cut_off` covers every answer that ended before it was complete. */
export type Finish = "done" | "tools" | "cut_off" | "refused";

/** Each token is counted once: input that was read from a cache is not part of `input`. */
export type TokenUsage = { input: number; cacheWrite: number; cacheRead: number; output: number };

export type ModelReply = {
  text: string;
  toolCalls: ToolCall[];
  finish: Finish;
  usage: TokenUsage;
  /** The reply as its API sent it. It goes back unchanged, because it may hold reasoning that only that API can read. */
  native: unknown;
};

/** US dollars for each million tokens. */
export type Prices = { [Kind in keyof TokenUsage]: number };

export interface ModelClient {
  /** Null when the prices are not known. Then calls are counted in tokens only. */
  readonly prices: Prices | null;
  send(agent: AgentName, request: ModelRequest): Promise<ModelReply>;
}

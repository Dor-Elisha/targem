import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { apiSchema, callModel, type Effort } from "./call-model";
import { RunStopped } from "./errors";
import type { AgentContext } from "./ports";
import type { AgentName } from "./types";

const ATTEMPTS = 2;

export type AskOptions<T> = {
  agent: AgentName;
  system: string;
  content: Anthropic.TextBlockParam[];
  schema: z.ZodType<T>;
  maxTokens: number;
  effort?: Effort;
  /** Describes what is wrong with a well-formed answer, or returns null. */
  check?: (value: T) => string | null;
};

type Outcome<T> = { ok: true; value: T } | { ok: false; problem: string };

function readAnswer<T>(reply: Anthropic.Message, { schema, check }: AskOptions<T>): Outcome<T> {
  const text = reply.content.findLast((block) => block.type === "text")?.text ?? "";
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: "The answer was not valid JSON." };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return { ok: false, problem: `The answer had the wrong shape: ${parsed.error.message}` };
  const problem = check?.(parsed.data) ?? null;
  return problem === null ? { ok: true, value: parsed.data } : { ok: false, problem };
}

/** Asks for one structured answer, with a single second chance when it cannot be used. */
export async function ask<T>(ctx: AgentContext, options: AskOptions<T>): Promise<T> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: options.content }];
  let problem = "";

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const reply = await callModel(ctx, options.agent, {
      max_tokens: options.maxTokens,
      system: options.system,
      messages,
      output_config: {
        effort: options.effort ?? "medium",
        format: { type: "json_schema", schema: apiSchema(options.schema) },
      },
    });
    if (reply.stop_reason !== "end_turn") {
      // The reply is incomplete, so it is dropped and the same request is sent again.
      problem = `The answer ended early (${reply.stop_reason}).`;
      continue;
    }
    const outcome = readAnswer(reply, options);
    if (outcome.ok) return outcome.value;
    problem = outcome.problem;
    messages.push(
      { role: "assistant", content: reply.content },
      { role: "user", content: `${problem}\nSend the complete corrected answer.` },
    );
  }
  throw new RunStopped("bad_model_output", `The ${options.agent} step gave no usable answer. ${problem}`);
}

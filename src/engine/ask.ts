import type { z } from "zod";
import { callModel } from "./call-model";
import { RunStopped } from "./errors";
import type { Effort, ModelMessage, ModelReply, TextPart } from "./model";
import type { AgentContext } from "./ports";
import type { AgentName } from "./types";

const ATTEMPTS = 2;

export type AskOptions<T> = {
  agent: AgentName;
  system: string;
  content: TextPart[];
  schema: z.ZodType<T>;
  maxTokens: number;
  effort?: Effort;
  /** Describes what is wrong with a well-formed answer, or returns null. */
  check?: (value: T) => string | null;
};

type Outcome<T> = { ok: true; value: T } | { ok: false; problem: string };

function readAnswer<T>(reply: ModelReply, { schema, check }: AskOptions<T>): Outcome<T> {
  let json: unknown;
  try {
    json = JSON.parse(reply.text);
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
  const messages: ModelMessage[] = [{ role: "user", content: options.content }];
  let problem = "";

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const reply = await callModel(ctx, options.agent, {
      system: options.system,
      messages,
      maxTokens: options.maxTokens,
      effort: options.effort ?? "medium",
      answer: options.schema,
    });
    if (reply.finish !== "done") {
      // The reply is incomplete, so it is dropped and the same request is sent again.
      problem = "The answer ended early.";
      continue;
    }
    const outcome = readAnswer(reply, options);
    if (outcome.ok) return outcome.value;
    problem = outcome.problem;
    messages.push(
      { role: "assistant", reply },
      { role: "user", content: `${problem}\nSend the complete corrected answer.` },
    );
  }
  throw new RunStopped("bad_model_output", `The ${options.agent} step gave no usable answer. ${problem}`);
}

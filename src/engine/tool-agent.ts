import type { z } from "zod";
import { callModel } from "./call-model";
import { RunStopped } from "./errors";
import type { Effort, ModelMessage, ToolCall, ToolResult, ToolSpec } from "./model";
import type { AgentContext } from "./ports";
import type { AgentName } from "./types";

const REPORTED_RESULT_LENGTH = 500;

type ToolOutcome = { ok: true; text: string } | { ok: false; text: string };

export type AgentTool = ToolSpec & {
  /** Validates the model's input before running. */
  call: (input: unknown) => Promise<ToolOutcome>;
};

export function defineTool<I>(tool: {
  name: string;
  description: string;
  schema: z.ZodType<I>;
  run: (input: I) => Promise<string>;
}): AgentTool {
  const { name, description, schema, run } = tool;
  return {
    name,
    description,
    schema,
    call: async (input) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) return { ok: false, text: `Invalid input: ${parsed.error.message}` };
      try {
        return { ok: true, text: await run(parsed.data) };
      } catch (error) {
        return { ok: false, text: error instanceof Error ? error.message : "The tool failed" };
      }
    },
  };
}

export type ToolAgentOptions<T> = {
  agent: AgentName;
  system: string;
  input: string;
  tools: AgentTool[];
  maxSteps: number;
  maxTokens: number;
  effort?: Effort;
  /** The tool that ends the loop once its input passes the check. */
  submit: {
    name: string;
    description: string;
    schema: z.ZodType<T>;
    check: (value: T) => string | null;
  };
};

/** Lets the model choose tools, step by step, until it submits an answer that passes the check. */
export async function runToolAgent<T>(ctx: AgentContext, options: ToolAgentOptions<T>): Promise<T> {
  const { agent, submit } = options;
  let submitted: { value: T } | null = null;

  const submitTool = defineTool({
    ...submit,
    run: async (value) => {
      const problem = submit.check(value);
      if (problem !== null) throw new Error(problem);
      submitted = { value };
      return "Accepted";
    },
  });
  const tools = [...options.tools, submitTool];
  const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));
  const messages: ModelMessage[] = [{ role: "user", content: options.input }];
  let reminded = false;

  async function runCall(call: ToolCall): Promise<ToolResult> {
    const outcome: ToolOutcome = (await toolsByName.get(call.name)?.call(call.input)) ?? {
      ok: false,
      text: `There is no tool named ${call.name}`,
    };
    ctx.emit({
      type: "tool_call",
      agent,
      tool: call.name,
      input: call.input,
      result: outcome.text.slice(0, REPORTED_RESULT_LENGTH),
      isError: !outcome.ok,
    });
    return { callId: call.id, name: call.name, text: outcome.text, isError: !outcome.ok };
  }

  for (let step = 0; step < options.maxSteps; step++) {
    const reply = await callModel(ctx, agent, {
      system: options.system,
      messages,
      maxTokens: options.maxTokens,
      effort: options.effort ?? "medium",
      tools: tools.map(({ name, description, schema }) => ({ name, description, schema })),
    });

    if (reply.finish === "done") {
      if (reminded) break;
      reminded = true;
      messages.push(
        { role: "assistant", reply },
        { role: "user", content: `Finish by calling ${submit.name}.` },
      );
      continue;
    }
    if (reply.finish !== "tools") {
      throw new RunStopped("bad_model_output", `The ${agent} step ended early.`);
    }

    const results = await Promise.all(reply.toolCalls.map(runCall));
    // Assigned inside a callback, which TypeScript's narrowing does not see.
    const accepted = submitted as { value: T } | null;
    if (accepted) return accepted.value;
    messages.push({ role: "assistant", reply }, { role: "tools", results });
  }
  throw new RunStopped("no_match", `The ${agent} step did not reach an answer within its limit.`);
}

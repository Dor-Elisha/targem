import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { apiSchema, callModel, type Effort } from "./call-model";
import { RunStopped } from "./errors";
import type { AgentContext } from "./ports";
import type { AgentName } from "./types";

const REPORTED_RESULT_LENGTH = 500;

type ToolOutcome = { ok: true; text: string } | { ok: false; text: string };

export type AgentTool = {
  name: string;
  description: string;
  schema: z.ZodType;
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

const describeTool = (tool: Pick<AgentTool, "name" | "description" | "schema">): Anthropic.Tool => ({
  name: tool.name,
  description: tool.description,
  strict: true,
  input_schema: apiSchema(tool.schema) as Anthropic.Tool.InputSchema,
});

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
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: options.input }];
  let reminded = false;

  async function runCall(call: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> {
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
    return { type: "tool_result", tool_use_id: call.id, content: outcome.text, is_error: !outcome.ok };
  }

  for (let step = 0; step < options.maxSteps; step++) {
    const reply = await callModel(ctx, agent, {
      max_tokens: options.maxTokens,
      system: options.system,
      messages,
      tools: tools.map(describeTool),
      cache_control: { type: "ephemeral" },
      output_config: { effort: options.effort ?? "medium" },
    });

    if (reply.stop_reason === "end_turn") {
      if (reminded) break;
      reminded = true;
      messages.push(
        { role: "assistant", content: reply.content },
        { role: "user", content: `Finish by calling ${submit.name}.` },
      );
      continue;
    }
    if (reply.stop_reason !== "tool_use") {
      throw new RunStopped("bad_model_output", `The ${agent} step ended early (${reply.stop_reason}).`);
    }

    const calls = reply.content.filter((block) => block.type === "tool_use");
    const results = await Promise.all(calls.map(runCall));
    // Assigned inside a callback, which TypeScript's narrowing does not see.
    const accepted = submitted as { value: T } | null;
    if (accepted) return accepted.value;
    messages.push({ role: "assistant", content: reply.content }, { role: "user", content: results });
  }
  throw new RunStopped("no_match", `The ${agent} step did not reach an answer within its limit.`);
}

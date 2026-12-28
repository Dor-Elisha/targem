import type Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { z } from "zod";
import { textReply, toolReply, type FakeReply } from "@/providers/fakes";
import { testContext } from "@tests/fixtures/context";
import { defineTool, runToolAgent } from "./tool-agent";

const search = (title: string) => ({ name: "search", input: { title } });
const submit = (id: number) => ({ name: "submit", input: { id } });

function setup(replies: FakeReply[]) {
  const searched: string[] = [];
  const test = testContext({ locate: replies });
  const tools = [
    defineTool({
      name: "search",
      description: "Search by title",
      schema: z.object({ title: z.string() }),
      run: async ({ title }) => {
        if (title === "broken") throw new Error("offline");
        searched.push(title);
        return `found ${title}`;
      },
    }),
  ];
  const run = () =>
    runToolAgent(test.ctx, {
      agent: "locate",
      system: "Find it.",
      input: "Quiet Harbor",
      tools,
      maxSteps: 12,
      maxTokens: 1000,
      submit: {
        name: "submit",
        description: "Finish",
        schema: z.object({ id: z.number() }),
        check: ({ id }) => (id === 7 ? null : `There is no id ${id}`),
      },
    });
  return { ...test, run, searched };
}

/** The tool results in the last message of a request. */
function resultsOf(messages: Anthropic.MessageParam[] | undefined): Anthropic.ToolResultBlockParam[] {
  const content = messages?.at(-1)?.content;
  return Array.isArray(content) ? content.flatMap((block) => (block.type === "tool_result" ? [block] : [])) : [];
}

it("runs a tool, returns its result and ends with the submitted value", async () => {
  const { run, model, events } = setup([toolReply([search("harbor")]), toolReply([submit(7)])]);
  await expect(run()).resolves.toEqual({ id: 7 });
  expect(resultsOf(model.calls[1]?.params.messages)).toMatchObject([{ content: "found harbor" }]);
  expect(events).toContainEqual(expect.objectContaining({ type: "tool_call", tool: "search", isError: false }));
});

it("answers two calls in one message", async () => {
  const { run, model } = setup([toolReply([search("a"), search("b")]), toolReply([submit(7)])]);
  await run();
  expect(resultsOf(model.calls[1]?.params.messages).map((r) => r.content)).toEqual(["found a", "found b"]);
});

it.each([
  ["invalid input", { name: "search", input: { title: 3 } }],
  ["an unknown tool", { name: "delete_all", input: {} }],
  ["a tool that throws", search("broken")],
])("reports %s as an error and carries on", async (_, call) => {
  const { run, model } = setup([toolReply([call]), toolReply([submit(7)])]);
  await expect(run()).resolves.toEqual({ id: 7 });
  expect(resultsOf(model.calls[1]?.params.messages)).toMatchObject([{ is_error: true }]);
});

it("lets the agent correct a rejected submission", async () => {
  const { run, model } = setup([toolReply([submit(3)]), toolReply([submit(7)])]);
  await expect(run()).resolves.toEqual({ id: 7 });
  expect(resultsOf(model.calls[1]?.params.messages)).toMatchObject([
    { is_error: true, content: "There is no id 3" },
  ]);
});

it("does not run tools from a cut-off reply", async () => {
  const { run, searched } = setup([toolReply([search("harbor")], "max_tokens")]);
  await expect(run()).rejects.toMatchObject({ reason: "bad_model_output" });
  expect(searched).toEqual([]);
});

it("reminds an agent that stops early, once", async () => {
  const recovered = setup([textReply("Done!"), toolReply([submit(7)])]);
  await expect(recovered.run()).resolves.toEqual({ id: 7 });
  const silent = setup([textReply("Done!"), textReply("Really done!")]);
  await expect(silent.run()).rejects.toMatchObject({ reason: "no_match" });
});

it("never makes a call beyond the limit", async () => {
  const { run, model } = setup(Array.from({ length: 20 }, () => toolReply([search("again")])));
  await expect(run()).rejects.toMatchObject({ reason: "no_match" });
  expect(model.calls).toHaveLength(12);
});

it("only ever appends to the conversation", async () => {
  const { run, model } = setup([toolReply([search("a")]), textReply("Hm"), toolReply([submit(3)]), toolReply([submit(7)])]);
  await run();
  model.calls.slice(1).forEach((call, i) => {
    const previous = model.calls[i]?.params.messages ?? [];
    expect(call.params.messages.slice(0, previous.length)).toEqual(previous);
  });
});

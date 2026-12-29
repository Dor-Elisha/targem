import { expect, it } from "vitest";
import { chooseModel, createModel, NO_KEY } from "./model-choice";

const keys = { ANTHROPIC_API_KEY: "key-1", OPENAI_API_KEY: "key-2", GEMINI_API_KEY: "key-3" };

it.each([
  ["ANTHROPIC_API_KEY", "anthropic", "claude-sonnet-5-6"],
  ["OPENAI_API_KEY", "openai", "gpt-6.2-sol"],
  ["GEMINI_API_KEY", "gemini", "gemini-helium"],
])("recognises the company from %s", (name, provider, model) => {
  expect(chooseModel({ [name]: " key " })).toEqual({ provider, model, apiKey: "key" });
});

it("prefers Anthropic, then OpenAI, when there are several keys", () => {
  expect(chooseModel(keys)?.provider).toBe("anthropic");
  expect(chooseModel({ ...keys, ANTHROPIC_API_KEY: " " })?.provider).toBe("openai");
});

it("lets a person choose another model", () => {
  expect(chooseModel({ GEMINI_API_KEY: "key", TARGEM_MODEL: " gemini-4-neon " })?.model).toBe("gemini-4-neon");
  expect(chooseModel({ GEMINI_API_KEY: "key", TARGEM_MODEL: "" })?.model).toBe("gemini-helium");
});

it("can be limited to one company", () => {
  expect(chooseModel(keys, "gemini")?.apiKey).toBe("key-3");
  expect(chooseModel({ OPENAI_API_KEY: "key-2" }, "anthropic")).toBeNull();
});

it("finds nothing without a key, and names every option", () => {
  expect(chooseModel({})).toBeNull();
  for (const name of Object.keys(keys)) expect(NO_KEY).toContain(name);
});

it("knows prices only where a cap needs them", () => {
  expect(createModel(chooseModel(keys)!).prices).not.toBeNull();
  expect(createModel(chooseModel(keys, "openai")!).prices).toBeNull();
  expect(createModel(chooseModel(keys, "gemini")!).prices).toBeNull();
});

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isKeyMissing, modelFor, readSettings } from "./settings";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

const demo = { mode: "demo", access: null };
const personal = { mode: "live", access: null };
const hosted = {
  VERCEL: "1",
  ANTHROPIC_API_KEY: "secret-key",
  ADMIN_PASSWORD: "long enough password",
  TARGEM_ORIGIN: "https://targem.example",
};

it("translates for real on a person's own computer, as soon as there is a key", () => {
  const env = { ANTHROPIC_API_KEY: "secret-key" };
  expect(readSettings(env)).toEqual(personal);
  expect(isKeyMissing(readSettings(env), env)).toBe(false);
});

it.each([undefined, "", "  "])("asks for a key instead of showing the demo (key: %j)", (key) => {
  const env = { ANTHROPIC_API_KEY: key };
  expect(readSettings(env)).toEqual(personal);
  expect(isKeyMissing(readSettings(env), env)).toBe(true);
});

it("takes a key of any company on a person's own computer", () => {
  const env = { GEMINI_API_KEY: "secret-key", TARGEM_MODEL: "gemini-4-neon" };
  expect(readSettings(env)).toEqual(personal);
  expect(isKeyMissing(readSettings(env), env)).toBe(false);
  expect(modelFor(readSettings(env), env)).toMatchObject({ provider: "gemini", model: "gemini-4-neon" });
});

it("uses only the default Anthropic model on a public address, where a cap applies", () => {
  const env = { ...hosted, OPENAI_API_KEY: "secret-key-2", TARGEM_MODEL: "claude-other" };
  expect(modelFor(readSettings(env), env)).toMatchObject({ provider: "anthropic", model: "claude-sonnet-5-6" });
  const withoutAnthropic = { ...env, ANTHROPIC_API_KEY: undefined };
  expect(readSettings(withoutAnthropic)).toEqual(demo);
});

it("never asks visitors of the demo or the tests for a key", () => {
  for (const env of [{ TARGEM_DEMO: "1" }, { TARGEM_FAKE: "1" }, { VERCEL: "1" }]) {
    expect(isKeyMissing(readSettings(env), env)).toBe(false);
  }
});

it("never runs for real in tests, and shows the demo wherever it is asked for", () => {
  expect(readSettings({ TARGEM_FAKE: "1", ANTHROPIC_API_KEY: "secret-key" }).mode).toBe("fake");
  expect(readSettings({ TARGEM_DEMO: "1", ANTHROPIC_API_KEY: "secret-key" })).toEqual(demo);
  expect(readSettings({ ...hosted, TARGEM_DEMO: "1" })).toEqual(demo);
});

it("controls access on a public address", () => {
  const access = { password: "long enough password", origin: "https://targem.example" };
  expect(readSettings(hosted)).toEqual({ mode: "live", access });
  expect(readSettings({ ...hosted, VERCEL: undefined })).toEqual({ mode: "live", access });
});

it.each([
  ["no key", { ANTHROPIC_API_KEY: undefined }],
  ["no password on Vercel", { ADMIN_PASSWORD: undefined }],
  ["no password on another server", { ADMIN_PASSWORD: undefined, VERCEL: undefined }],
  ["a short password", { ADMIN_PASSWORD: "short" }],
  ["a short password on another server", { ADMIN_PASSWORD: "short", VERCEL: undefined }],
  ["no address", { TARGEM_ORIGIN: undefined }],
  ["an address with a path", { TARGEM_ORIGIN: "https://targem.example/" }],
  ["only a key", { ADMIN_PASSWORD: undefined, TARGEM_ORIGIN: undefined }],
])("shows only the demo on a public address with %s, without printing secrets", (_, changes) => {
  expect(readSettings({ ...hosted, ...changes })).toEqual(demo);
  expect(vi.mocked(console.error).mock.calls.join()).not.toMatch(/short|secret/);
});

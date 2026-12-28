import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readSettings } from "./settings";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

const demo = { mode: "demo", access: null };
const hosted = { TARGEM_LIVE: "1", VERCEL: "1", ADMIN_PASSWORD: "long enough password", TARGEM_ORIGIN: "https://targem.example" };

it("stays a demo unless real translation is unlocked", () => {
  expect(readSettings({})).toEqual(demo);
  expect(readSettings({ ...hosted, TARGEM_LIVE: "0", ANTHROPIC_API_KEY: "key" })).toEqual(demo);
  expect(readSettings({ TARGEM_LIVE: "1" })).toEqual({ mode: "live", access: null });
});

it("never runs for real in tests", () => {
  expect(readSettings({ TARGEM_FAKE: "1", TARGEM_LIVE: "1" }).mode).toBe("fake");
});

it("controls access when it has a password and an address", () => {
  expect(readSettings(hosted)).toEqual({
    mode: "live",
    access: { password: "long enough password", origin: "https://targem.example" },
  });
});

it.each([
  ["no password on a server", { ADMIN_PASSWORD: undefined }],
  ["a short password", { ADMIN_PASSWORD: "short" }],
  ["a short password on this computer", { ADMIN_PASSWORD: "short", VERCEL: undefined }],
  ["no address", { TARGEM_ORIGIN: undefined }],
  ["an address with a path", { TARGEM_ORIGIN: "https://targem.example/" }],
])("falls back to the demo with %s, without printing the password", (_, changes) => {
  expect(readSettings({ ...hosted, ...changes })).toEqual(demo);
  expect(vi.mocked(console.error).mock.calls.join()).not.toContain("short");
});

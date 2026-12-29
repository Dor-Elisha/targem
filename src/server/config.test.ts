import { expect, it } from "vitest";
import { readAddon, readAddonLink, readApiKey, readDatabase } from "./config";

const complete = {
  ANTHROPIC_API_KEY: "secret-1",
  ADDON_URL: "https://addon.example/secret-2",
  ADDON_PASSWORD: "secret-3",
};

it("reads the key without asking for an addon", () => {
  expect(readApiKey({ ANTHROPIC_API_KEY: " secret-1 " })).toBe("secret-1");
  expect(() => readApiKey({})).toThrow("Missing settings: ANTHROPIC_API_KEY. Add them to .env.local and restart.");
});

it("reads the addon", () => {
  expect(readAddon(complete)).toEqual({ url: "https://addon.example/secret-2", password: "secret-3" });
});

it("names every missing setting without printing the others", () => {
  const attempt = () => readAddon({ ...complete, ADDON_URL: " ", ADDON_PASSWORD: undefined });
  expect(attempt).toThrow("Missing settings: ADDON_URL, ADDON_PASSWORD. Add them to .env.local and restart.");
  expect(attempt).not.toThrow(/secret/);
});

it.each(["addon.example/secret-2", "http://addon.example/secret-2"])("rejects the address %s without printing it", (url) => {
  const attempt = () => readAddon({ ...complete, ADDON_URL: url });
  expect(attempt).toThrow("ADDON_URL must be an https address.");
});

it("reads the database settings", () => {
  expect(readDatabase({ KV_REST_API_URL: "https://db", KV_REST_API_TOKEN: "t" })).toEqual({ url: "https://db", token: "t" });
  expect(() => readDatabase({ KV_REST_API_URL: "https://db" })).toThrow("Missing settings: KV_REST_API_TOKEN.");
});

it("offers the guest address of the addon", () => {
  const link = { manifest: "https://addon.example/guest/manifest.json", install: "stremio://addon.example/guest/manifest.json" };
  for (const end of ["", "/", "/manifest.json"]) {
    expect(readAddonLink({ ...complete, ADDON_GUEST_URL: `https://addon.example/guest${end}` })).toEqual(link);
  }
});

it.each([undefined, "", "http://addon.example/guest", complete.ADDON_URL, `${complete.ADDON_URL}/manifest.json`])(
  "never offers the owner's address or an unusable one (case %#)",
  (url) => expect(readAddonLink({ ...complete, ADDON_GUEST_URL: url })).toBeNull(),
);

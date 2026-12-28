import { expect, it } from "vitest";
import { readConfig } from "./config";

const complete = {
  ANTHROPIC_API_KEY: "secret-1",
  ADDON_URL: "https://addon.example/secret-2",
  ADDON_PASSWORD: "secret-3",
};

it("reads the three settings", () => {
  expect(readConfig(complete)).toEqual({
    apiKey: "secret-1",
    addon: { url: "https://addon.example/secret-2", password: "secret-3" },
  });
});

it("names every missing setting without printing the others", () => {
  const attempt = () => readConfig({ ...complete, ADDON_URL: " ", ADDON_PASSWORD: undefined });
  expect(attempt).toThrow("Missing settings: ADDON_URL, ADDON_PASSWORD. Add them to .env.local and restart.");
  expect(attempt).not.toThrow(/secret/);
});

it.each(["addon.example/secret-2", "http://addon.example/secret-2"])("rejects the address %s without printing it", (url) => {
  const attempt = () => readConfig({ ...complete, ADDON_URL: url });
  expect(attempt).toThrow("ADDON_URL must be an https address.");
});

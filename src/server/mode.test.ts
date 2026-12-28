import { expect, it } from "vitest";
import { readMode } from "./mode";

it("stays a demo unless real translation is unlocked", () => {
  expect(readMode({})).toBe("demo");
  expect(readMode({ TARGEM_LIVE: "0", ANTHROPIC_API_KEY: "key" })).toBe("demo");
  expect(readMode({ TARGEM_LIVE: "1" })).toBe("live");
});

it("never runs for real in tests", () => {
  expect(readMode({ TARGEM_FAKE: "1", TARGEM_LIVE: "1" })).toBe("fake");
});

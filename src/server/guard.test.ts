import { expect, it } from "vitest";
import { isAllowedHost, isOwnRequest } from "./guard";
import type { Settings } from "./settings";

const post = (headers: Record<string, string>) => new Request("http://127.0.0.1:3200/api/runs", { method: "POST", headers });
const own = { host: "127.0.0.1:3200", origin: "http://127.0.0.1:3200", "content-type": "application/json" };

const local: Settings = { mode: "live", access: null };
const demo: Settings = { mode: "demo", access: null };
const hosted: Settings = { mode: "live", access: { password: "", origin: "https://targem.example" } };
const site = { host: "targem.example", origin: "https://targem.example", "content-type": "application/json" };

it.each<[string, Settings, Record<string, string>]>([
  ["on 127.0.0.1", local, own],
  ["on localhost", local, { ...own, host: "localhost:3200", origin: "http://localhost:3200" }],
  ["with a charset", local, { ...own, "content-type": "application/json; charset=utf-8" }],
  ["of the demo under any address", demo, site],
  ["of the hosted app", hosted, site],
])("accepts a request from the app %s", (_, settings, headers) => expect(isOwnRequest(post(headers), settings)).toBe(true));

it.each<[string, Settings, Record<string, string>]>([
  ["another host", local, { ...own, host: "evil.com", origin: "http://evil.com" }],
  ["a host that only starts like ours", local, { ...own, host: "localhost.evil.com:3200", origin: "http://localhost.evil.com:3200" }],
  ["a foreign origin", local, { ...own, origin: "https://evil.com" }],
  ["another port", local, { ...own, origin: "http://127.0.0.1:8080" }],
  ["a hidden origin", local, { ...own, origin: "null" }],
  ["no origin", local, { host: own.host, "content-type": own["content-type"] }],
  ["a form body", local, { ...own, "content-type": "text/plain" }],
  ["a foreign origin in the demo", demo, { ...site, origin: "https://evil.com" }],
  ["a hidden origin in the demo", demo, { ...site, origin: "null" }],
  ["a foreign origin when hosted", hosted, { ...site, origin: "https://evil.com" }],
  ["plain http when hosted", hosted, { ...site, origin: "http://targem.example" }],
  ["a foreign host that matches its origin when hosted", hosted, { ...site, host: "evil.com", origin: "https://evil.com" }],
])("rejects %s", (_, settings, headers) => expect(isOwnRequest(post(headers), settings)).toBe(false));

it("keeps a private app on this computer", () => {
  expect(isAllowedHost(post({ host: "localhost:3200" }), local)).toBe(true);
  expect(isAllowedHost(post({ host: "evil.com" }), local)).toBe(false);
  expect(isAllowedHost(post({ host: "evil.com" }), { mode: "fake", access: null })).toBe(false);
  expect(isAllowedHost(post({ host: "targem.example" }), demo)).toBe(true);
  expect(isAllowedHost(post({ host: "targem.example" }), hosted)).toBe(true);
});

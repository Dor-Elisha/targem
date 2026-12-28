import { expect, it } from "vitest";
import { isLocalHost, isOwnPost } from "./guard";

const post = (headers: Record<string, string>) => new Request("http://127.0.0.1:3200/api/runs", { method: "POST", headers });
const own = { host: "127.0.0.1:3200", origin: "http://127.0.0.1:3200", "content-type": "application/json" };

it.each([
  ["127.0.0.1", own],
  ["localhost", { ...own, host: "localhost:3200", origin: "http://localhost:3200" }],
  ["a content type with a charset", { ...own, "content-type": "application/json; charset=utf-8" }],
])("accepts a request from the app on %s", (_, headers) => expect(isOwnPost(post(headers))).toBe(true));

it.each([
  ["another host", { ...own, host: "evil.com", origin: "http://evil.com" }],
  ["a host that only starts like ours", { ...own, host: "localhost.evil.com:3200", origin: "http://localhost.evil.com:3200" }],
  ["a foreign origin", { ...own, origin: "https://evil.com" }],
  ["another port", { ...own, origin: "http://127.0.0.1:8080" }],
  ["a hidden origin", { ...own, origin: "null" }],
  ["no origin", { host: own.host, "content-type": own["content-type"] }],
  ["a form body", { ...own, "content-type": "text/plain" }],
])("rejects %s", (_, headers) => expect(isOwnPost(post(headers))).toBe(false));

it("checks the host of a plain request", () => {
  expect(isLocalHost(post({ host: "localhost:3200" }))).toBe(true);
  expect(isLocalHost(post({ host: "evil.com" }))).toBe(false);
});

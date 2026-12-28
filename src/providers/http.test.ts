import { expect, it } from "vitest";
import { stubFetch } from "@tests/fixtures/fetch";
import { fetchText, MAX_BYTES } from "./http";

it("reads text from an allowed host", async () => {
  const { fetchFn } = stubFetch({ "https://subs5.strem.io/": new Response("שלום") });
  await expect(fetchText("https://subs5.strem.io/a", fetchFn)).resolves.toBe("שלום");
});

it.each([
  "http://v3-cinemeta.strem.io/x",
  "https://strem.io.evil.com/x",
  "https://evilstrem.io/x",
  "https://user@evil.com/x",
  "file:///etc/passwd",
])("refuses %s", async (url) => {
  const { fetchFn, requests } = stubFetch({});
  await expect(fetchText(url, fetchFn)).rejects.toThrow("not an allowed address");
  expect(requests).toEqual([]);
});

it("follows a redirect only to an allowed host", async () => {
  const to = (location: string) => new Response(null, { status: 302, headers: { location } });
  const good = stubFetch({
    "https://kitsu.io/a": to("https://kitsu.io/b"),
    "https://kitsu.io/b": new Response("ok"),
  });
  await expect(fetchText("https://kitsu.io/a", good.fetchFn)).resolves.toBe("ok");
  const bad = stubFetch({ "https://kitsu.io/a": to("https://evil.com/b") });
  await expect(fetchText("https://kitsu.io/a", bad.fetchFn)).rejects.toThrow("not an allowed address");
});

it("stops reading a body that is too large, whatever its headers say", async () => {
  const body = new ReadableStream<Uint8Array>({
    pull: (controller) => controller.enqueue(new Uint8Array(MAX_BYTES / 2)),
  });
  const { fetchFn } = stubFetch({ "https://kitsu.io/": () => new Response(body) });
  await expect(fetchText("https://kitsu.io/a", fetchFn)).rejects.toThrow("too large");
});

it("reports a failed status", async () => {
  const { fetchFn } = stubFetch({ "https://kitsu.io/": new Response("no", { status: 500 }) });
  await expect(fetchText("https://kitsu.io/a", fetchFn)).rejects.toThrow("kitsu.io answered 500");
});

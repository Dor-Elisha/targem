import { expect, it } from "vitest";
import { jsonResponse, stubFetch } from "@tests/fixtures/fetch";
import { StremioAddon } from "./addon";

const url = "https://addon.example/secret-key";
const password = "secret-password";
const ref = { imdb: "tt1000001", season: 2, episode: 13 };

const addonWith = (replies: Parameters<typeof stubFetch>[0]) => {
  const stub = stubFetch(replies);
  return { addon: new StremioAddon({ url: `${url}/`, password }, stub.fetchFn), requests: stub.requests };
};
const bodyOf = (init: RequestInit | undefined): unknown => JSON.parse(String(init?.body));

it("lists what is already uploaded", async () => {
  const items = [{ ...ref, title: "Quiet Harbor", name: "x", v: 1 }, { ...ref, episode: 14 }];
  const { addon, requests } = addonWith({ [`${url}/api/list`]: jsonResponse({ items }) });
  await expect(addon.list()).resolves.toEqual([
    { ...ref, title: "Quiet Harbor" },
    { ...ref, episode: 14, title: "" },
  ]);
  expect(bodyOf(requests[0]?.init)).toEqual({ password });
});

it("uploads with a readable file name", async () => {
  const { addon, requests } = addonWith({ [`${url}/api/upload`]: jsonResponse({ ok: true }) });
  await addon.save({ ...ref, title: "Quiet Harbor!", srt: "text", kitsuId: "501" });
  expect(bodyOf(requests[0]?.init)).toEqual({
    password,
    ...ref,
    title: "Quiet Harbor!",
    name: "Quiet.Harbor.S02E13.he.srt",
    kitsu: "501",
    text: "text",
  });
});

it("reads a file back without a cached copy", async () => {
  const { addon, requests } = addonWith({ [`${url}/file/`]: new Response("שלום") });
  await expect(addon.read(ref)).resolves.toBe("שלום");
  expect(requests[0]?.url).toMatch(/\/file\/\d{13}\/tt1000001\/2\/13\.srt$/);
});

it("reads nothing when the file is not there", async () => {
  const { addon } = addonWith({ [`${url}/file/`]: new Response("Not found", { status: 404 }) });
  await expect(addon.read(ref)).resolves.toBeNull();
});

it.each([
  ["a wrong password", { [`${url}/api/list`]: jsonResponse({ error: "no" }, 401) }, "The addon rejected the password."],
  ["a wrong address", { [`${url}/api/list`]: new Response("Not found", { status: 404 }) }, "The addon was not found. Check its address."],
  ["a failing addon", { [`${url}/api/list`]: new Response("", { status: 500 }) }, "The addon answered with an error (500)."],
  ["no connection", {}, "Could not reach the addon."],
])("explains %s without revealing secrets", async (_, replies: Parameters<typeof stubFetch>[0], message) => {
  const error: unknown = await addonWith(replies).addon.list().catch((e: unknown) => e);
  expect(error).toMatchObject({ reason: "provider_error", message });
  expect(JSON.stringify([String(error), error, (error as Error).cause])).not.toContain("secret");
});

it("holds episodes only", async () => {
  const { addon, requests } = addonWith({});
  const movie = { imdb: "tt1000009", kind: "movie" as const, year: 2016 };
  await expect(addon.save({ ...movie, title: "Harbor Lantern", srt: "text", kitsuId: null })).rejects.toThrow("The addon holds episodes only.");
  await expect(addon.read(movie)).resolves.toBeNull();
  expect(requests).toEqual([]);
});

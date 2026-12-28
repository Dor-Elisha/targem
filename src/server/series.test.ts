import { expect, it, vi } from "vitest";
import type { SeriesCatalog } from "@/lib/series";
import { seasonsResponse, suggestionsResponse } from "./series";

const suggestion = { imdb: "tt1000001", name: "Quiet Harbor", year: "2024", poster: null };
const catalog: SeriesCatalog = {
  suggestSeries: async () => [suggestion],
  listAllEpisodes: async () => [{ season: 1, episode: 1, name: "The Lamp", released: "2025-01-01" }],
};
const offline = async () => {
  throw new Error("secret address");
};
const get = (path: string, host = "127.0.0.1:3200") => new Request(`http://${host}${path}`, { headers: { host } });

it("suggests series", async () => {
  const response = await suggestionsResponse(get("/api/series?q=quiet"), catalog);
  await expect(response.json()).resolves.toEqual([suggestion]);
});

it.each(["", "%20a%20", "a".repeat(101)])("does not search for %j", async (query) => {
  const suggestSeries = vi.fn(catalog.suggestSeries);
  const response = await suggestionsResponse(get(`/api/series?q=${query}`), { ...catalog, suggestSeries });
  await expect(response.json()).resolves.toEqual([]);
  expect(suggestSeries).not.toHaveBeenCalled();
});

it("lists seasons with what is in the cloud", async () => {
  const uploaded = async () => [{ imdb: "tt1000001", season: 1, episode: 1, title: "" }];
  const response = await seasonsResponse(get("/"), "tt1000001", catalog, uploaded);
  await expect(response.json()).resolves.toEqual({
    seasons: [{ season: 1, episodes: [{ episode: 1, name: "The Lamp", blockedBy: "cloud" }] }],
    isCloudChecked: true,
  });
});

it("still lists seasons when the cloud cannot be read", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const response = await seasonsResponse(get("/"), "tt1000001", catalog, offline);
  await expect(response.json()).resolves.toMatchObject({ seasons: [{ season: 1 }], isCloudChecked: false });
  log.mockRestore();
});

it("explains a catalog that does not answer, without details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const broken = { suggestSeries: offline, listAllEpisodes: offline };
  for (const response of [
    await suggestionsResponse(get("/api/series?q=quiet"), broken),
    await seasonsResponse(get("/"), "tt1000001", broken, async () => []),
  ]) {
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ error: "The series catalog is not responding" });
  }
  log.mockRestore();
});

it("refuses other hosts and ids that are not from IMDb", async () => {
  expect((await suggestionsResponse(get("/api/series?q=quiet", "evil.example"), catalog)).status).toBe(403);
  expect((await seasonsResponse(get("/", "evil.example"), "tt1000001", catalog, async () => [])).status).toBe(403);
  expect((await seasonsResponse(get("/"), "../x", catalog, async () => [])).status).toBe(404);
});

it("offers only the recorded episode in the demo", async () => {
  const only = { imdb: "tt1000009", season: 1, episode: 1 };
  const response = await seasonsResponse(get("/"), "tt1000001", catalog, async () => [], only);
  await expect(response.json()).resolves.toMatchObject({ seasons: [{ episodes: [{ blockedBy: "demo" }] }] });
});

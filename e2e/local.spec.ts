import { expect, test } from "@playwright/test";

// A fresh copy on someone's computer, before a key was added.
const baseURL = "http://127.0.0.1:3204";
test.use({ baseURL });

test("explains how to add a key, without a demo or anyone to ask", async ({ page }) => {
  await page.route("**/api/series?*", (route) =>
    route.fulfill({ json: [{ imdb: "tt0000001", name: "Quiet Harbor", year: "2024", poster: null }] }),
  );
  await page.route("**/api/series/tt*", (route) =>
    route.fulfill({
      json: { seasons: [{ season: 1, episodes: [{ episode: 1, name: "The Lamp", blockedBy: null }] }], isLibraryChecked: true },
    }),
  );
  await page.goto("/");
  const panel = page.getByRole("region", { name: "Add your API key to translate" });
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText(["Get a key", "Give it to Targem", "Refresh this page"]);
  for (const [name, address] of [
    ["Anthropic", "https://platform.claude.com/settings/keys"],
    ["OpenAI", "https://platform.openai.com/api-keys"],
    ["Gemini", "https://aistudio.google.com/apikey"],
  ] as const) {
    await expect(panel.getByRole("link", { name })).toHaveAttribute("href", address);
  }
  await expect(panel.getByLabel("Line to paste")).toHaveValue(/^npm --prefix .+ run --silent agent -- open settings$/);
  await expect(page.getByRole("main")).not.toContainText(/demo|contact|invite|stremio/i);

  await page.getByRole("combobox", { name: "Series" }).fill("quiet");
  await page.getByRole("option", { name: "Quiet Harbor" }).click();
  await expect(page.getByLabel("Episode")).toHaveValue("1");
  await expect(page.getByRole("button", { name: "Translate to Hebrew" })).toBeDisabled();
});

test("names the missing setting when a run is asked for anyway", async ({ request }) => {
  const data = { title: "Quiet Harbor", target: { imdb: "tt0000001", season: 1, episode: 1 } };
  const response = await request.post("/api/runs", { data, headers: { origin: baseURL } });
  expect(response.status()).toBe(500);
  expect(await response.json()).toEqual({
    error: "No API key. Add ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY to .env.local and restart.",
  });
});

test("has nothing to manage", async ({ request }) => {
  expect((await request.get("/admin")).status()).toBe(404);
});

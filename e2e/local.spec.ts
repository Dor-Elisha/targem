import { expect, test } from "@playwright/test";
import { expectOnlyHebrew, useHebrew } from "./hebrew-page";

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

test("can copy the line again and again, and says each time that it worked", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const line = await page.getByLabel("Line to paste").inputValue();
  const copy = page.getByRole("button", { name: "Copy", exact: true });
  const copied = page.getByRole("status").filter({ hasText: "Copied" });
  for (let time = 0; time < 2; time++) {
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await copy.click();
    await expect(copied).toBeVisible();
    await expect(copy).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(line);
  }
  await expect(copied).toHaveCount(0);
});

test("names the missing setting when a run is asked for anyway", async ({ request }) => {
  const data = { title: "Quiet Harbor", target: { imdb: "tt0000001", season: 1, episode: 1 } };
  const response = await request.post("/api/runs", { data, headers: { origin: baseURL } });
  expect(response.status()).toBe(500);
  expect(await response.json()).toEqual({
    code: "settings",
    error: "No API key. Add ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY to .env.local and restart.",
  });
});

test("has nothing to manage", async ({ request }) => {
  expect((await request.get("/admin")).status()).toBe(404);
});

test("explains the key in Hebrew, with the line to paste from left to right", async ({ page, context }) => {
  await useHebrew(context, baseURL);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "כדי לתרגם צריך להוסיף מפתח API" }).getByRole("heading", { level: 3 })).toHaveText([
    "קבלת מפתח",
    "הוספת המפתח ל־Targem",
    "רענון הדף",
  ]);
  await expect(page.getByLabel("שורה להדבקה")).toHaveAttribute("dir", "ltr");
  await expectOnlyHebrew(page.getByRole("main"));
});

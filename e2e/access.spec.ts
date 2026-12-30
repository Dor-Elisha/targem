import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { expectOnlyHebrew, useHebrew } from "./hebrew-page";

const baseURL = "http://127.0.0.1:3203";
test.use({ baseURL });

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const translate = (page: Page) => page.getByRole("button", { name: "Translate to Hebrew" });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function logIn(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("Password").fill("password for tests");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Who has access" })).toBeVisible();
}

async function invite(page: Page, name: string, episodes: number): Promise<string> {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Episodes").fill(String(episodes));
  await page.getByRole("button", { name: "Create link" }).click();
  return page.getByLabel(`Link for ${name}`).inputValue();
}

/** A guest has their own browser. */
async function accept(browser: Browser, link: string): Promise<Page> {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await page.goto(link);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(`${baseURL}/`);
  return page;
}

async function choose(page: Page, season: number, episode: number) {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Series" }).fill("quiet");
  await page.getByRole("option", { name: "Quiet Harbor" }).click();
  await page.getByLabel("Season").selectOption({ label: `Season ${season}` });
  await page.getByRole("combobox", { name: "Episode" }).selectOption(String(episode));
}

test("gives a guest one episode, from the link to the file", async ({ page, browser }) => {
  await logIn(page);
  const link = await invite(page, "Noa", 1);
  await expect(page.getByRole("listitem").filter({ hasText: "Noa" })).toContainText("0 of 1 episode used");

  const guest = await accept(browser, link);
  await expect(guest.getByText("1 of 1 episode left")).toBeVisible();
  await choose(guest, 2, 1);
  await translate(guest).click();
  await guest.waitForURL(/\/runs\//);
  await expect(title(guest)).toHaveText("Your subtitles are ready");

  const ready = guest.getByRole("region", { name: "Subtitles" });
  await expect(ready.getByRole("link", { name: "Add to Stremio" })).toHaveAttribute("href", /^stremio:\/\/.*\/manifest\.json$/);
  const download = guest.waitForEvent("download");
  await ready.getByRole("link", { name: "Download subtitles" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Quiet.Harbor.S02E01.he.srt");
  expect(await readFile(await file.path(), "utf8")).toMatch(/-->[^]*[א-ת]/);

  const runPath = new URL(guest.url()).pathname;
  await choose(guest, 2, 2);
  await expect(guest.getByText("0 of 1 episode left")).toBeVisible();
  await expect(guest.getByRole("heading", { name: "You have used all your episodes" })).toBeVisible();
  await expect(translate(guest)).toBeDisabled();
  await page.goto("/admin");
  await expect(page.getByRole("listitem").filter({ hasText: "Noa" })).toContainText("1 of 1 episode used");

  const other = await accept(browser, await invite(page, "Adam", 1));
  expect((await other.goto(runPath))?.status()).toBe(404);
  expect((await page.goto(runPath))?.status()).toBe(200);
});

test("ends access when the owner revokes it", async ({ page, browser }) => {
  await logIn(page);
  const link = await invite(page, "Tamar", 2);
  const guest = await accept(browser, link);
  await choose(guest, 2, 3);

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Revoke Tamar" }).click();
  await expect(page.getByRole("button", { name: "Revoke Tamar" })).toHaveCount(0);

  await translate(guest).click();
  await expect(guest.getByText("Your invite no longer works.")).toBeVisible();
  await guest.goto("/");
  await expect(guest.getByRole("heading", { name: "Your invite no longer works" })).toBeVisible();
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
});

test("never starts a paid translation from the end of a demo", async ({ page, browser }) => {
  await logIn(page);
  const guest = await accept(browser, await invite(page, "Lior", 1));
  await guest.goto(`/runs/demo-${(Date.now() - 600_000).toString(36)}`);
  await expect(title(guest)).toHaveText("Your subtitles are ready");
  await expect(guest.getByRole("button", { name: "Play the demo again" })).toHaveCount(0);
  await expect(guest.getByRole("link", { name: "Translate an episode" })).toBeVisible();
});

test("shows a visitor only the demo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Play the demo" })).toBeVisible();
  const headers = { origin: baseURL };
  const target = { imdb: "tt0000001", season: 1, episode: 1 };
  expect((await page.request.post("/api/runs", { headers, data: { title: "Quiet Harbor", target } })).status()).toBe(409);
  expect((await page.request.post("/api/admin/guests", { headers, data: { name: "Me", episodes: 20 } })).status()).toBe(403);
  expect((await page.request.get("/api/subtitles/tt0000001/2/1")).status()).toBe(404);
  await page.goto("/admin");
  await page.getByLabel("Password").fill("a wrong password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Wrong password.")).toBeVisible();
});

test("keeps an invite out of search engines and unused until Start", async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await logIn(page);
  const link = await invite(page, "A name that is quite long for a small phone", 3);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  const preview = await (await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } })).newPage();
  await preview.goto(link);
  await expect(preview.getByRole("heading", { name: "Dor invited you to translate 3 episodes" })).toBeVisible();
  await expect(preview.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(preview.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  expect(await overflow(preview)).toBeLessThanOrEqual(0);
  await preview.goto("/");
  await expect(preview.getByRole("button", { name: "Play the demo" })).toBeVisible();
});

test("has no movies online, not even for the owner", async ({ page }) => {
  await logIn(page);
  await page.goto("/");
  await expect(title(page)).toHaveText("Which episode do you want in Hebrew?");
  await page.getByRole("combobox", { name: "Series" }).fill("harbor");
  await expect(page.getByRole("option")).toHaveText([/^Quiet Harbor\s*2024$/]);

  const target = { imdb: "tt0000101", kind: "movie", year: 2016 };
  const headers = { origin: baseURL };
  const started = await page.request.post("/api/runs", { headers, data: { title: "Harbor Lantern", target } });
  expect(started.status()).toBe(409);
  await expect(started.json()).resolves.toMatchObject({ error: "Movies can only be translated on your own computer" });
  expect((await page.request.get("/api/movies/tt0000101")).status()).toBe(404);
  expect((await page.request.get("/api/subtitles/tt0000101")).status()).toBe(404);
});

test("invites and manages in Hebrew", async ({ page, browser, context }) => {
  await useHebrew(context, baseURL);
  const main = page.getByRole("main");
  await page.goto("/admin");
  await expect(page.getByLabel("סיסמה")).toHaveAttribute("dir", "ltr");
  await page.getByLabel("סיסמה").fill("wrong");
  await page.getByRole("button", { name: "היכנס" }).click();
  await expect(page.getByText("הסיסמה שגויה.")).toBeVisible();
  await page.getByLabel("סיסמה").fill("password for tests");
  await page.getByRole("button", { name: "היכנס" }).click();
  await page.getByLabel("שם").fill("Dana");
  await page.getByLabel("פרקים").fill("2");
  await page.getByRole("button", { name: "צור קישור" }).click();
  const link = await page.getByLabel("קישור עבור").inputValue();
  await expect(page.getByRole("listitem").filter({ hasText: "Dana" })).toContainText("נוצלו 0 מתוך 2 פרקים");
  await expectOnlyHebrew(main);

  const theirs = await browser.newContext({ baseURL });
  await useHebrew(theirs, baseURL);
  const guest = await theirs.newPage();
  await guest.goto(link);
  await expect(title(guest)).toHaveText("הזמנה מ־\u2068Dor\u2069 לתרגם 2 פרקים");
  await expectOnlyHebrew(guest.getByRole("main"));
  await guest.getByRole("button", { name: "התחל" }).click();
  await expect(guest.getByText("נשארו 2 מתוך 2 פרקים")).toBeVisible();
  await guest.setViewportSize({ width: 320, height: 700 });
  expect(await overflow(guest)).toBeLessThanOrEqual(0);

  await page.goto("/");
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(page.getByRole("link", { name: "נהל גישה" })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

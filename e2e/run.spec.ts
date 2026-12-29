import { expect, test, type Page } from "@playwright/test";

const search = (page: Page) => page.getByRole("combobox", { name: "Series" });
const option = (page: Page, name: string) => page.getByRole("option", { name });
const season = (page: Page) => page.getByLabel("Season");
const episodes = (page: Page) => page.getByLabel("Episode");
const translate = (page: Page) => page.getByRole("button", { name: "Translate" });
const money = /\$|\b(cost|paid|price|cap)\b/i;
const status = (page: Page) => page.getByTestId("run-status");

async function choose(page: Page, series = "Quiet Harbor") {
  await page.goto("/");
  await search(page).fill(series.slice(0, 5));
  await option(page, series).click();
  await expect(season(page)).toBeVisible();
}

async function start(page: Page, episode: number) {
  await choose(page);
  await episodes(page).selectOption(String(episode));
  await translate(page).click();
  await page.waitForURL(/\/runs\//);
}

test("translates an episode and explains what happened", async ({ page }) => {
  await start(page, 2);
  await expect(status(page)).toHaveText("Ready");
  await expect(page.getByRole("heading", { name: "Quiet Harbor S01E02" })).toBeVisible();

  const corrections = page.getByRole("region", { name: "Corrections" });
  await expect(corrections).toContainText("Mira is a woman");
  const before = corrections.getByText("אתה יורד למזח?");
  await expect(before).toHaveAttribute("dir", "rtl");
  await expect(corrections.getByText("את יורדת למזח?")).toHaveAttribute("lang", "he");

  await expect(page.getByRole("region", { name: "Uncertain lines" })).toContainText("לא ברור");
  await expect(page.getByRole("region", { name: "New in the glossary" })).toContainText("פעמון הגאות");

  await page.getByText("Review", { exact: true }).click();
  await expect(page.getByText("Round 1: 1 problem")).toBeVisible();
  await expect(page.getByText("Round 2: no problems")).toBeVisible();

  for (const summary of await page.locator("summary").all()) await summary.click();
  await expect(page.getByRole("main")).not.toContainText(money);

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Quiet Harbor S01E02/ })).toContainText("Ready");
  await expect(page.getByRole("main")).not.toContainText(money);
});

test("suggests series while typing", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("qui");
  await expect(page.getByRole("option")).toHaveText([/Quiet Harbor.*2024/, /The Quiet Hours.*2019/]);
  await search(page).fill("quiet hou");
  await expect(page.getByRole("option")).toHaveCount(1);
  await search(page).fill("zzz");
  await expect(page.getByText("No series found")).toBeVisible();
  await search(page).fill("q");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByText("No series found")).toHaveCount(0);
});

test("offers the seasons and episodes that exist", async ({ page }) => {
  await choose(page);
  await expect(season(page).getByRole("option")).toHaveText(["Season 1", "Season 2"]);
  await expect(episodes(page).getByRole("option")).toHaveCount(12);
  await season(page).selectOption({ label: "Season 2" });
  await expect(episodes(page).getByRole("option")).toHaveCount(8);
  await expect(episodes(page)).toHaveValue("1");

  await page.getByRole("button", { name: "Change" }).click();
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("");
});

test("marks an episode that is already translated", async ({ page }) => {
  await start(page, 1);
  await expect(status(page)).toHaveText("Ready");
  await choose(page);
  await expect(episodes(page).getByRole("option", { name: /^1\b.*Already translated/ })).toHaveCount(1);
  await expect(episodes(page)).not.toHaveValue("1");

  await episodes(page).selectOption("1");
  await expect(translate(page)).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download subtitles" }).click();
  expect((await download).suggestedFilename()).toBe("Quiet.Harbor.S01E01.he.srt");
});

test("only offers a file on a private computer, not an addon", async ({ page }) => {
  await start(page, 9);
  await expect(status(page)).toHaveText("Ready");
  await expect(page.getByRole("link", { name: "Download subtitles" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(/stremio|addon|upload/i);
});

test("says which language an episode without English was translated from", async ({ page }) => {
  await start(page, 11);
  await expect(status(page)).toHaveText("Ready");
  const report = page.getByRole("main");
  await expect(report).toContainText("There were no usable English subtitles, so this was translated from Spanish.");
  await expect(report).toContainText("Timing comes from the Spanish file and was not checked against your video.");
});

test("stops with the agent's explanation, and can be resumed", async ({ page }) => {
  await start(page, 12);
  await expect(status(page)).toHaveText("Stopped");
  await expect(page.getByText("Episode 12 has no subtitles yet.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(money);
});

test("says when an episode was translated in the meantime, without calling the model", async ({ page }) => {
  const other = await page.context().newPage();
  await choose(other);
  await episodes(other).selectOption("3");

  await start(page, 3);
  await expect(status(page)).toHaveText("Ready");
  await translate(other).click();
  await other.waitForURL(/\/runs\//);
  await expect(status(other)).toHaveText("Already translated");
  await expect(other.getByText("Quiet Harbor S01E03 is already translated.")).toBeVisible();
  await expect(other.getByTestId("model-call")).toHaveCount(0);
  await expect(other.getByRole("button", { name: "Resume" })).toHaveCount(0);
});

test("shows every event once after a reload, and refuses a second run", async ({ page }) => {
  const second = await page.context().newPage();
  await choose(second);
  await episodes(second).selectOption("5");

  await start(page, 4);
  await expect(status(page)).toHaveText("Running");
  await translate(second).click();
  await expect(second.getByRole("link", { name: "Open the active run" })).toBeVisible();

  await page.reload();
  await expect(status(page)).toHaveText("Ready");
  await page.getByText("Locate", { exact: true }).click();
  const calls = page.getByTestId("step-locate").getByTestId("model-call");
  await expect(calls).toHaveCount(4);
  await page.reload();
  await page.getByText("Locate", { exact: true }).click();
  await expect(calls).toHaveCount(4);
});

test("works with the keyboard alone", async ({ page }) => {
  await page.goto("/");
  await expect(search(page)).toBeFocused();
  await page.keyboard.type("quiet");
  await expect(page.getByRole("option")).toHaveCount(2);
  await expect(option(page, "Quiet Harbor")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(option(page, "The Quiet Hours")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");

  await expect(season(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(episodes(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/runs\//);
  await expect(status(page)).toHaveText("Ready");
  await page.getByTestId("step-locate").locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("step-locate").getByTestId("model-call").first()).toBeVisible();
});

test("fits a phone without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await choose(page);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await start(page, 7);
  await expect(status(page)).toHaveText("Ready");
  for (const summary of await page.locator("summary").all()) await summary.click();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto("/");
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("refuses requests that do not come from the app", async ({ request }) => {
  const data = { title: "Quiet Harbor", target: { imdb: "tt0000001", season: 1, episode: 8 } };
  const foreign = await request.post("/api/runs", { data, headers: { origin: "https://evil.example" } });
  expect(foreign.status()).toBe(403);
});

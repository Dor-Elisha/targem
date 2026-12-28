import { expect, test, type Page } from "@playwright/test";

const input = (page: Page) => page.getByLabel("Episode");
const translate = (page: Page) => page.getByRole("button", { name: "Translate" });
const status = (page: Page) => page.getByTestId("run-status");

async function start(page: Page, episode: string) {
  await page.goto("/");
  await input(page).fill(episode);
  await translate(page).click();
  await page.waitForURL(/\/runs\//);
}

test("translates an episode and explains what happened", async ({ page }) => {
  await start(page, "Quiet Harbor S01E02");
  await expect(status(page)).toHaveText("Uploaded");
  await expect(page.getByRole("heading", { name: "Quiet Harbor S01E02" })).toBeVisible();

  const corrections = page.getByRole("region", { name: "Corrections" });
  await expect(corrections).toContainText("Mira is a woman");
  const before = corrections.getByText("אתה יורד למזח?");
  await expect(before).toHaveAttribute("dir", "rtl");
  await expect(corrections.getByText("את יורדת למזח?")).toHaveAttribute("lang", "he");

  await expect(page.getByRole("region", { name: "Uncertain lines" })).toContainText("לא ברור");
  await expect(page.getByRole("region", { name: "New in the glossary" })).toContainText("פעמון הגאות");
  await expect(page.getByTestId("cost")).toHaveText(/^\$0\.\d{2} of \$3\.00$/);

  await page.getByText("Review", { exact: true }).click();
  await expect(page.getByText("Round 1: 1 problem")).toBeVisible();
  await expect(page.getByText("Round 2: no problems")).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Quiet Harbor S01E02/ })).toContainText("Uploaded");
});

test("asks for an episode number", async ({ page }) => {
  await page.goto("/");
  await input(page).fill("Quiet Harbor");
  await translate(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Add an episode number, for example S02E13" })).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("does not ask about cost before a run", async ({ page }) => {
  await page.goto("/");
  await expect(translate(page)).toBeVisible();
  await expect(page.getByLabel("Cost cap")).toHaveCount(0);
});

test("stops with the agent's explanation when there is no such episode", async ({ page }) => {
  await start(page, "Quiet Harbor S09E09");
  await expect(status(page)).toHaveText("Stopped");
  await expect(page.getByText("Quiet Harbor has one season, so there is no season 9.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(page.getByLabel("Cost cap")).toHaveCount(0);
});

test("does not replace an uploaded episode unless asked to", async ({ page }) => {
  await start(page, "Quiet Harbor S01E03");
  await expect(status(page)).toHaveText("Uploaded");
  await start(page, "Quiet Harbor S01E03");
  await expect(status(page)).toHaveText("Stopped");
  await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(0);

  await page.goto("/");
  await input(page).fill("Quiet Harbor S01E03");
  await page.getByLabel("Replace the existing upload").check();
  await translate(page).click();
  await page.waitForURL(/\/runs\//);
  await expect(status(page)).toHaveText("Uploaded");
});

test("shows every event once after a reload, and refuses a second run", async ({ page }) => {
  await start(page, "Quiet Harbor S01E04");
  await expect(status(page)).toHaveText("Running");

  const second = await page.context().newPage();
  await second.goto("/");
  await input(second).fill("Quiet Harbor S01E05");
  await translate(second).click();
  await expect(second.getByRole("link", { name: "Open the active run" })).toBeVisible();

  await page.reload();
  await expect(status(page)).toHaveText("Uploaded");
  await page.getByText("Locate", { exact: true }).click();
  const calls = page.getByTestId("step-locate").getByTestId("model-call");
  await expect(calls).toHaveCount(4);
  await page.reload();
  await page.getByText("Locate", { exact: true }).click();
  await expect(calls).toHaveCount(4);
});

test("works with the keyboard alone", async ({ page }) => {
  await page.goto("/");
  await expect(input(page)).toBeFocused();
  await page.keyboard.type("Quiet Harbor S01E06");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/runs\//);
  await expect(status(page)).toHaveText("Uploaded");
  await page.getByTestId("step-locate").locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("step-locate").getByTestId("model-call").first()).toBeVisible();
});

test("fits a phone without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await start(page, "Quiet Harbor S01E07");
  await expect(status(page)).toHaveText("Uploaded");
  for (const summary of await page.locator("summary").all()) await summary.click();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto("/");
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("refuses requests that do not come from the app", async ({ request }) => {
  const data = { input: "Quiet Harbor S01E08", replace: false, capUsd: 3 };
  const foreign = await request.post("/api/runs", { data, headers: { origin: "https://evil.example" } });
  expect(foreign.status()).toBe(403);
});

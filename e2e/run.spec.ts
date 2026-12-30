import { expect, test, type Page } from "@playwright/test";

const search = (page: Page) => page.getByRole("combobox", { name: "Series" });
const option = (page: Page, name: string) => page.getByRole("option", { name });
const season = (page: Page) => page.getByLabel("Season");
const episodes = (page: Page) => page.getByLabel("Episode");
const translate = (page: Page) => page.getByRole("button", { name: "Translate to Hebrew" });
const money = /\$|\b(cost|paid|price|cap)\b/i;
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const details = (page: Page) => page.getByRole("dialog", { name: "Technical details" });
const openDetails = (page: Page) => page.getByRole("button", { name: "Technical details" }).click();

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
  await expect(title(page)).toHaveText("Your subtitles are ready");
  const main = page.getByRole("main");
  await expect(main).toContainText("Quiet Harbor, season 1, episode 2");
  await expect(main).toContainText(/All \d+ lines are in Hebrew\./);
  await expect(main).not.toContainText(/token|correction|uncertain|glossary|\{"/i);
  await openDetails(page);

  const corrections = page.getByRole("region", { name: "Corrections" });
  await expect(corrections).toContainText("Mira is a woman");
  const before = corrections.getByText("אתה יורד למזח?");
  await expect(before).toHaveAttribute("dir", "rtl");
  await expect(corrections.getByText("את יורדת למזח?")).toHaveAttribute("lang", "he");

  await expect(page.getByRole("region", { name: "Uncertain lines" })).toContainText("לא ברור");
  await expect(page.getByRole("region", { name: "New in the glossary" })).toContainText("פעמון הגאות");

  await details(page).getByText("Review", { exact: true }).click();
  await expect(page.getByText("Round 1: 1 problem")).toBeVisible();
  await expect(page.getByText("Round 2: no problems")).toBeVisible();

  for (const summary of await page.locator("summary").all()) await summary.click();
  await expect(details(page)).not.toContainText(money);

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Quiet Harbor, season 1, episode 2/ })).toContainText("Ready");
  await expect(page.getByRole("main")).not.toContainText(money);
});

test("suggests series while typing", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("qui");
  await expect(page.getByRole("option")).toHaveText([/Quiet Harbor.*2024/, /The Quiet Hours.*2019/]);
  await search(page).fill("quiet hou");
  await expect(page.getByRole("option")).toHaveCount(1);
  await search(page).fill("zzz");
  await expect(page.getByText("No series or movies found")).toBeVisible();
  await search(page).fill("q");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByText("No series or movies found")).toHaveCount(0);
});

test("offers the seasons and episodes that exist", async ({ page }) => {
  await choose(page);
  await expect(season(page).getByRole("option")).toHaveText(["Season 1", "Season 2"]);
  await expect(episodes(page).getByRole("option")).toHaveCount(12);
  await season(page).selectOption({ label: "Season 2" });
  await expect(episodes(page).getByRole("option")).toHaveCount(8);
  await expect(episodes(page)).toHaveValue("1");

  await page.getByRole("button", { name: "Choose another series" }).click();
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("");
});

test("marks an episode that is already translated", async ({ page }) => {
  await start(page, 1);
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await choose(page);
  await expect(episodes(page).getByRole("option", { name: /^1\b.*Already translated/ })).toHaveCount(1);
  await expect(episodes(page)).not.toHaveValue("1");

  await episodes(page).selectOption("1");
  await expect(translate(page)).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download subtitles" }).click();
  expect((await download).suggestedFilename()).toBe("Quiet.Harbor.S01E01.he.srt");
});

test("says so when the file cannot be read, instead of saving the error as a file", async ({ page }) => {
  await start(page, 8);
  await expect(title(page)).toHaveText("Your subtitles are ready");
  const downloads: string[] = [];
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  await page.route("**/api/subtitles/**", (route) => route.fulfill({ status: 502, body: "Not a file" }));
  await download(page).click();
  await expect(page.getByText("The subtitles could not be downloaded. Try again in a minute.")).toBeVisible();
  expect(downloads).toEqual([]);

  await page.unroute("**/api/subtitles/**");
  const file = page.waitForEvent("download");
  await download(page).click();
  expect((await file).suggestedFilename()).toBe("Quiet.Harbor.S01E08.he.srt");
  await expect(page.getByText("The subtitles could not be downloaded")).toHaveCount(0);
});

test("only offers a file on a private computer, not an addon", async ({ page }) => {
  await start(page, 9);
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await expect(page.getByRole("link", { name: "Download subtitles" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(/stremio|addon|upload/i);
});

test("says which language an episode without English was translated from", async ({ page }) => {
  await start(page, 11);
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await openDetails(page);
  const report = details(page);
  await expect(report).toContainText("There were no usable English subtitles, so this was translated from Spanish.");
  await expect(report).toContainText("Timing comes from the Spanish file and was not checked against your video.");
});

test("stops with the agent's explanation, and can be resumed", async ({ page }) => {
  await start(page, 12);
  await expect(title(page)).toHaveText("The translation stopped");
  await expect(page.getByRole("main").getByText("Episode 12 has no subtitles yet.")).toBeVisible();
  // The first agent stopped, so there is nothing finished to speak of.
  await expect(page.getByRole("main")).not.toContainText("finished steps");
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(money);
});

test("says when an episode was translated in the meantime, without calling the model", async ({ page }) => {
  const other = await page.context().newPage();
  await choose(other);
  await episodes(other).selectOption("3");

  await start(page, 3);
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await translate(other).click();
  await other.waitForURL(/\/runs\//);
  await expect(title(other)).toHaveText("Already translated");
  await expect(other.getByText("Quiet Harbor S01E03 is already translated.")).toBeVisible();
  await expect(other.getByTestId("model-call")).toHaveCount(0);
  await expect(other.getByRole("button", { name: "Continue" })).toHaveCount(0);
});

test("shows every event once after a reload, and refuses a second run", async ({ page }) => {
  const second = await page.context().newPage();
  await choose(second);
  await episodes(second).selectOption("5");

  await start(page, 4);
  await expect(title(page)).toHaveText("Translating your episode");
  await translate(second).click();
  await expect(second.getByRole("link", { name: "Open the active run" })).toBeVisible();

  await page.reload();
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await openDetails(page);
  await details(page).getByText("Locate", { exact: true }).click();
  const calls = page.getByTestId("step-locate").getByTestId("model-call");
  await expect(calls).toHaveCount(4);
  await page.reload();
  await openDetails(page);
  await details(page).getByText("Locate", { exact: true }).click();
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
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await page.getByRole("button", { name: "Technical details" }).focus();
  await page.keyboard.press("Enter");
  await page.getByTestId("step-locate").locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("step-locate").getByTestId("model-call").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(details(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Technical details" })).toBeFocused();
});

test("fits a phone without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await choose(page);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await start(page, 7);
  await expect(title(page)).toHaveText("Your subtitles are ready");
  expect(await overflow()).toBeLessThanOrEqual(0);
  await openDetails(page);
  for (const summary of await page.locator("summary").all()) await summary.click();
  expect(await details(page).evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(0);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto("/");
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("keeps the band in place from page to page, also for a long name without a poster", async ({ page }) => {
  const name = "The Remarkably Long and Winding Chronicle of the Lighthouse Keepers of Quiet Harbor Island";
  await page.route("**/api/series?*", (route) => route.fulfill({ json: [{ imdb: "tt0000001", name, year: "2024", poster: null }] }));
  const heights = () => page.locator("[data-band]").evaluateAll((parts) => parts.reduce((sum, part) => sum + part.clientHeight, 0));
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const home = await heights();
    await search(page).fill("remark");
    await option(page, name).click();
    await expect(title(page)).toHaveText(name);
    await expect(season(page)).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    if (width > 1000) expect(await heights()).toBe(home);
  }
});

test("refuses requests that do not come from the app", async ({ request }) => {
  const data = { title: "Quiet Harbor", target: { imdb: "tt0000001", season: 1, episode: 8 } };
  const foreign = await request.post("/api/runs", { data, headers: { origin: "https://evil.example" } });
  expect(foreign.status()).toBe(403);
});

async function chooseMovie(page: Page, name: string) {
  await page.goto("/");
  await search(page).fill("lantern");
  await option(page, name).click();
  await expect(title(page)).toHaveText(name);
}
const download = (page: Page) => page.getByRole("link", { name: "Download subtitles" });

test("shows series and movies together, and says which is which", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("harbor");
  await expect(page.getByRole("option")).toHaveText([/Quiet Harbor.*Series.*2024/, /Harbor Lantern.*Movie.*2016/]);
});

test("translates a movie, and then offers its file", async ({ page }) => {
  await chooseMovie(page, "Harbor Lantern");
  const main = page.getByRole("main");
  await expect(main).toContainText("Movie · 2016");
  await expect(main).toContainText("A movie takes longer than an episode.");
  await expect(main).toContainText("Keep Targem open until it is done.");
  await expect(season(page)).toHaveCount(0);
  await expect(main).not.toContainText(/Hebrew subtitles already exist/);
  await expect(main).not.toContainText(money);

  await translate(page).click();
  await page.waitForURL(/\/runs\//);
  await expect(title(page)).toHaveText("Translating your movie");
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await expect(main).toContainText("Harbor Lantern (2016)");
  await expect(main).toContainText("Harbor.Lantern.2016.BluRay.srt");
  await expect(main).not.toContainText(/episode|\bseason/i);
  const file = page.waitForEvent("download");
  await download(page).click();
  expect((await file).suggestedFilename()).toBe("Harbor Lantern 2016.he.srt");
  await openDetails(page);
  await expect(details(page)).not.toContainText(/episode/i);
  await expect(details(page)).not.toContainText(money);

  await chooseMovie(page, "Harbor Lantern");
  await expect(main).toContainText("This movie is already translated.");
  await expect(download(page)).toBeVisible();
  await expect(translate(page)).toHaveCount(0);
});

test("says what is known about a movie before it is translated", async ({ page }) => {
  const main = page.getByRole("main");
  await chooseMovie(page, "Lantern Bay");
  await expect(main).toContainText("Hebrew subtitles already exist for this movie.");
  await expect(main).toContainText("You can still translate it with Targem.");
  await expect(translate(page)).toBeEnabled();

  await chooseMovie(page, "Lantern Winter");
  await expect(main).toContainText("There are none in another language to translate from.");
  await expect(translate(page)).toBeDisabled();

  await chooseMovie(page, "The Last Lantern");
  await expect(main).toContainText("This movie has no subtitles to translate from yet.");
  await expect(translate(page)).toBeDisabled();

  await chooseMovie(page, "Lantern Street");
  await expect(main).toContainText("We could not check which subtitles exist.");
  await expect(translate(page)).toBeEnabled();

  await page.getByRole("button", { name: "Choose something else" }).click();
  await expect(search(page)).toBeVisible();
});

test("chooses a movie with the keyboard, also on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.keyboard.type("lantern bay");
  await expect(option(page, "Lantern Bay")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(translate(page)).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

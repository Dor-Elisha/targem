import { expect, test, type Page } from "@playwright/test";
import { expectOnlyHebrew, overflow, useHebrew } from "./hebrew-page";

const baseURL = "http://127.0.0.1:3205";
test.use({ baseURL });

const html = (page: Page) => page.locator("html");
const main = (page: Page) => page.getByRole("main");
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const toHebrew = (page: Page) => page.getByRole("button", { name: "עברית" });
const toEnglish = (page: Page) => page.getByRole("button", { name: "English" });
const search = (page: Page) => page.getByRole("combobox", { name: "סדרה או סרט" });
const translate = (page: Page) => page.getByRole("button", { name: "תרגם לעברית" });
const details = (page: Page) => page.getByRole("dialog", { name: "פרטים טכניים" });
const isolated = (name: string) => `\u2068${name}\u2069`;

async function choose(page: Page, episode: number) {
  await page.goto("/");
  await search(page).fill("quiet");
  await page.getByRole("option", { name: "Quiet Harbor" }).click();
  await page.getByLabel("פרק").selectOption(String(episode));
}

async function start(page: Page, episode: number) {
  await choose(page, episode);
  await translate(page).click();
  await page.waitForURL(/\/runs\//);
}

test.describe("the choice", () => {
  test.use({ locale: "he-IL" });

  test("starts in English, and is remembered after a click", async ({ page }) => {
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("lang", "en");
    await expect(html(page)).toHaveAttribute("dir", "ltr");
    await toHebrew(page).click();
    await expect(html(page)).toHaveAttribute("lang", "he");
    await expect(html(page)).toHaveAttribute("dir", "rtl");
    await expect(title(page)).toHaveText("מה לתרגם לעברית?");
    await page.reload();
    await expect(html(page)).toHaveAttribute("dir", "rtl");
    await toEnglish(page).click();
    await expect(title(page)).toHaveText("What do you want in Hebrew?");
    await expect(html(page)).toHaveAttribute("dir", "ltr");
  });

  test("keeps the row of the logo in place, and works with the keyboard", async ({ page }) => {
    await page.goto("/runs/nothing");
    const places = () => page.locator("header a, header button").evaluateAll((parts) => parts.map((part) => Math.round(part.getBoundingClientRect().x)));
    const before = await places();
    await expect(toEnglish(page)).toHaveAttribute("aria-pressed", "true");
    await toHebrew(page).focus();
    await page.keyboard.press("Enter");
    await expect(html(page)).toHaveAttribute("dir", "rtl");
    await expect(toHebrew(page)).toHaveAttribute("aria-pressed", "true");
    await expect(toHebrew(page)).toBeFocused();
    expect(await places()).toEqual(before);
  });

  test("ignores a language that does not exist", async ({ page, context }) => {
    await context.addCookies([{ name: "targem_language", value: "fr", url: baseURL }]);
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("lang", "en");
  });
});

test("keeps what was chosen, and a run that is under way", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Series or movie" }).fill("quiet");
  await page.getByRole("option", { name: "Quiet Harbor" }).click();
  await page.getByLabel("Season").selectOption({ label: "Season 2" });
  await page.getByLabel("Episode").selectOption("4");
  await toHebrew(page).click();
  await expect(page.getByLabel("עונה")).toHaveValue("2");
  await expect(page.getByLabel("פרק")).toHaveValue("4");

  await translate(page).click();
  await page.waitForURL(/\/runs\//);
  await expect(title(page)).toHaveText("הפרק שלך בתרגום");
  await toEnglish(page).click();
  await expect(title(page)).toHaveText("Translating your episode");
  await toHebrew(page).click();
  await expect(title(page)).toHaveText("הכתוביות שלך מוכנות");

  await toEnglish(page).click();
  await expect(title(page)).toHaveText("Your subtitles are ready");
  await page.goBack();
  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(title(page)).toHaveText("What do you want in Hebrew?");
});

test.describe("in Hebrew", () => {
  test.beforeEach(({ context }) => useHebrew(context, baseURL));

  test("goes from the search to the file, with names left as they are", async ({ page }) => {
    await page.goto("/");
    await expect(search(page)).toHaveAttribute("placeholder", "שם הסדרה או הסרט באנגלית");
    await expect(search(page)).not.toHaveAttribute("dir");
    await expectOnlyHebrew(main(page));
    await search(page).fill("zzz");
    await expect(search(page)).toHaveAttribute("dir", "auto");
    await expect(page.getByText("לא נמצאו סדרה או סרט. החיפוש עובד עם שמות באנגלית.")).toBeVisible();

    await choose(page, 2);
    await expect(title(page)).toHaveText(isolated("Quiet Harbor"));
    await expectOnlyHebrew(main(page));
    await translate(page).click();
    await expect(title(page)).toHaveText("הפרק שלך בתרגום");
    await expect(page.getByTestId("agent-locate")).toContainText("איתור");
    await expect(title(page)).toHaveText("הכתוביות שלך מוכנות");
    await expect(main(page)).toContainText(`${isolated("Quiet Harbor")}, עונה 1, פרק 2`);
    await expect(main(page)).toContainText(/כל \d+ השורות בעברית\./);
    await expectOnlyHebrew(main(page));
    await expect(page).toHaveTitle(`${isolated("Quiet Harbor S01E02")} · Targem`);

    const file = page.waitForEvent("download");
    await page.getByRole("link", { name: "הורד כתוביות" }).click();
    expect((await file).suggestedFilename()).toBe("Quiet.Harbor.S01E02.he.srt");
    await page.goto("/");
    await expect(page.getByRole("link", { name: /Quiet Harbor.*עונה 1, פרק 2/ })).toContainText("מוכן");
  });

  test("opens the details beside their button, with the log of the agents in English", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await start(page, 5);
    await expect(title(page)).toHaveText("הכתוביות שלך מוכנות");
    await page.getByRole("button", { name: "פרטים טכניים" }).click();
    await expect.poll(async () => (await details(page).boundingBox())?.x).toBe(1440 - 576);
    await expect(details(page)).toHaveCSS("direction", "rtl");
    await expect(page.getByRole("region", { name: "תיקונים" })).toContainText("לפני");
    await expect(page.getByRole("region", { name: "כדאי לדעת" })).toContainText("התזמון נלקח מהקובץ באנגלית");
    await expectOnlyHebrew(details(page));
    for (const summary of await details(page).locator("summary").all()) await summary.click();
    await expect(details(page).getByText("Round 2: no problems")).toBeVisible();
  });

  test("explains a stop, and keeps the original message in the details", async ({ page }) => {
    await start(page, 12);
    await expect(title(page)).toHaveText("התרגום נעצר");
    await expect(main(page)).toContainText("לא נמצאו כתוביות שאפשר לתרגם מהן.");
    await expectOnlyHebrew(main(page));
    await expect(page.getByRole("button", { name: "המשך" })).toBeVisible();
    await page.getByRole("button", { name: "פרטים טכניים" }).click();
    await expect(details(page)).toContainText("ההודעה המקורית: Episode 12 has no subtitles yet.");
  });

  test("explains a refused request, with a way to the active run", async ({ page }) => {
    const second = await page.context().newPage();
    await choose(second, 7);
    await start(page, 6);
    await translate(second).click();
    await expect(second.getByText("תרגום אחר עדיין רץ.")).toBeVisible();
    await second.getByRole("link", { name: "עבור לתרגום הפעיל" }).click();
    await expect(second).toHaveURL(page.url());
    await expect(title(page)).toHaveText("הכתוביות שלך מוכנות");
  });

  test("shows a movie and its notes", async ({ page }) => {
    await page.goto("/");
    await search(page).fill("lantern bay");
    await page.getByRole("option", { name: "Lantern Bay" }).click();
    await expect(main(page)).toContainText("סרט · 2018");
    await expect(main(page)).toContainText("כבר יש כתוביות בעברית לסרט הזה.");
    await expect(translate(page)).toBeEnabled();
    await expectOnlyHebrew(main(page));
  });

  test("keeps the punctuation of names in place", async ({ page }) => {
    const names = ["Harbor!!", "86", "Harbor; Gate 0"];
    const found = names.map((name, index) => ({ imdb: `tt000000${index + 1}`, name, year: "2024", poster: null }));
    const episodes = [{ episode: 1, name: "Who's there?", blockedBy: "finished" }];
    await page.route("**/api/series?*", (route) => route.fulfill({ json: found }));
    await page.route("**/api/series/tt*", (route) => route.fulfill({ json: { seasons: [{ season: 1, episodes }], isLibraryChecked: true } }));
    for (const [index, name] of names.entries()) {
      await page.goto("/");
      await search(page).fill("harbor");
      await page.getByRole("option").nth(index).click();
      await expect(title(page)).toHaveText(isolated(name));
    }
    await expect(page.getByLabel("פרק").getByRole("option")).toHaveText([`1 · ${isolated("Who's there?")} · כבר תורגם`]);
  });

  test("says that a page does not exist", async ({ page }) => {
    await page.goto("/nothing-here");
    await expect(title(page)).toHaveText("הדף הזה לא קיים");
    await expectOnlyHebrew(main(page));
  });
});

test("fits the narrowest phone in both languages", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await useHebrew(context, baseURL);
  await start(page, 9);
  await expect(title(page)).toHaveText("הכתוביות שלך מוכנות");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await toEnglish(page).click();
  await expect(title(page)).toHaveText("Your subtitles are ready");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.goto("/");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

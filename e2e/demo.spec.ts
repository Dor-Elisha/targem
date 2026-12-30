import { expect, test, type Page } from "@playwright/test";
import { expectOnlyHebrew, overflow, useHebrew } from "./hebrew-page";

test.use({ baseURL: "http://127.0.0.1:3202" });

const recorded = { imdb: "tt7441658", name: "Black Clover", year: "2017", poster: null };
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const agent = (page: Page, name: string) => page.getByTestId(`agent-${name}`);
const openDetails = (page: Page) => page.getByRole("button", { name: "Technical details" }).click();
const startedAgo = (ms: number) => `/runs/demo-${(Date.now() - ms).toString(36)}`;

/** The catalog is a public service, so tests answer in its place. */
async function mockCatalog(page: Page) {
  const block = (episode: number) => ({ episode, name: `Part ${episode}`, blockedBy: episode === 12 ? null : "demo" });
  const seasons = [
    { season: 1, episodes: [1, 2].map(block) },
    { season: 2, episodes: [11, 12, 13].map(block) },
  ];
  await page.route("**/api/series?*", (route) => route.fulfill({ json: [recorded] }));
  await page.route("**/api/series/tt*", (route) => route.fulfill({ json: { seasons, isLibraryChecked: true } }));
}

test("keeps real translation locked and says whom to contact", async ({ page }) => {
  await page.goto("/");
  await expect(title(page)).toHaveText("Which episode do you want in Hebrew?");
  await expect(page.getByText("Other episodes need access.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Request access" })).toHaveAttribute("href", /^mailto:/);

  const headers = { origin: "http://127.0.0.1:3202" };
  const target = { imdb: "tt0944947", season: 1, episode: 1 };
  const response = await page.request.post("/api/runs", { headers, data: { title: "Game of Thrones", target } });
  expect(response.status()).toBe(409);
  for (const path of ["/admin", "/api/subtitles/tt7441658/2/12"]) {
    expect((await page.request.get(path)).status()).toBe(404);
  }
});

test("replays the recorded run from the search", async ({ page }) => {
  await mockCatalog(page);
  await page.goto("/");
  await page.getByRole("combobox", { name: "Series" }).fill("black");
  await page.getByRole("option", { name: "Black Clover" }).click();
  await expect(page.getByLabel("Season")).toHaveValue("2");
  await expect(page.getByLabel("Episode")).toHaveValue("12");
  await expect(page.getByLabel("Episode").locator("option").first()).toHaveText(/Not in the demo/);
  await page.getByRole("button", { name: "Translate to Hebrew" }).click();

  await page.waitForURL(/\/runs\/demo-/);
  await expect(title(page)).toHaveText("Translating your episode");
  await expect(agent(page, "review")).toContainText("Next");
  await openDetails(page);
  await expect(page.getByTestId("step-locate").locator("summary")).toBeVisible();
  await expect(page.getByTestId("step-publish")).toContainText("Waiting");
});

test("plays the demo with one click", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play the demo" }).click();
  await page.waitForURL(/\/runs\/demo-/);
  await expect(agent(page, "locate")).toContainText("Working");
  await expect(agent(page, "locate")).toContainText("Done");
  await expect(agent(page, "analyze")).toContainText("Working");
});

test("continues where the replay should be, and ends with lines instead of a file", async ({ page }) => {
  await page.goto(startedAgo(8_000));
  await expect(agent(page, "locate")).toContainText("Done");
  await expect(agent(page, "analyze")).toContainText("Working");
  await page.goto(startedAgo(25_000));
  await expect(page.getByText(/^\d of 8 scenes are done$/)).toBeVisible();

  await page.goto(startedAgo(37_000));
  await expect(title(page)).toHaveText("Translating your episode");
  await expect(title(page)).toHaveText("Your subtitles are ready");
  const main = page.getByRole("main");
  await expect(main.locator('[lang="he"][dir="rtl"]')).toHaveCount(4);
  await expect(main).toContainText("אחזיר את כל הקסם");
  await expect(page.getByRole("link", { name: "Request access" })).toHaveAttribute("href", /^mailto:/);
  await expect(main).toContainText("dorelisha21@gmail.com");
  await expect(page.getByRole("link", { name: /download/i })).toHaveCount(0);

  await openDetails(page);
  await expect(page.getByRole("region", { name: "Corrections" }).getByRole("listitem")).toHaveCount(6);
  await expect(page.getByRole("region", { name: "New in the glossary" })).toContainText("Zora");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Play the demo again" }).click();
  await expect(agent(page, "locate")).toContainText("Working");
});

test("shows one line at a time, or all of them with reduced motion", async ({ page }) => {
  const visible = () => page.locator('main [lang="he"]').evaluateAll((lines) => lines.filter((line) => getComputedStyle(line).opacity === "1").length);
  await page.goto(startedAgo(600_000));
  await expect.poll(visible).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(visible).toBe(4);
});

test("keeps the numbers of the recorded run in the details", async ({ page }) => {
  await page.goto(startedAgo(600_000));
  await expect(page.getByRole("main")).not.toContainText(/token|\{"/);
  await openDetails(page);
  const details = page.getByRole("dialog");
  for (const summary of await details.locator("summary").all()) await summary.click();
  await expect(details.getByText("17,796 out, 90.3 s")).toBeVisible();
  await expect(details).not.toContainText(/\$|\b(cost|paid|price|cap)\b/i);
});

test("fits a phone without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", startedAgo(10_000), startedAgo(600_000), "/nothing-here"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

test("sends the headers that protect a page in the browser", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers).toMatchObject({
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
  });
  expect(headers).not.toHaveProperty("x-powered-by");
});

test("loads nothing that the content policy blocks", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) problems.push(message.text());
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Play the demo" })).toBeEnabled();
  await page.getByRole("button", { name: "Play the demo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Translating your episode");
  expect(problems).toEqual([]);
});

test("plays no movie and knows none", async ({ request }) => {
  const target = { imdb: "tt0944947", kind: "movie", year: 2017 };
  const headers = { origin: "http://127.0.0.1:3202" };
  expect((await request.post("/api/runs", { headers, data: { title: "x", target } })).status()).toBe(409);
  expect((await request.get("/api/movies/tt0944947")).status()).toBe(404);
});

test("allows the second address that the poster service redirects to", async ({ request }) => {
  const policy = (await request.get("/")).headers()["content-security-policy"] ?? "";
  const images = policy.split("; ").find((rule) => rule.startsWith("img-src"));
  expect(images).toContain("https://images.metahub.space");
  expect(images).toContain("https://live.metahub.space");
});

test("plays in Hebrew from the start page to the end", async ({ page, context }) => {
  await useHebrew(context, "http://127.0.0.1:3202");
  const main = page.getByRole("main");
  await page.goto("/");
  await expect(title(page)).toHaveText("איזה פרק לתרגם לעברית?");
  await expect(page.getByRole("link", { name: "בקש גישה" })).toBeVisible();
  await expectOnlyHebrew(main);
  await page.getByRole("button", { name: "הפעל את הדמו" }).click();
  await expect(agent(page, "locate")).toContainText("בעבודה");
  await expectOnlyHebrew(main);

  await page.goto(startedAgo(25_000));
  await expect(page.getByText(/^\d מתוך 8 סצנות מוכנות$/)).toBeVisible();
  await page.goto(startedAgo(600_000));
  await expect(title(page)).toHaveText("הכתוביות שלך מוכנות");
  await expect(main).toContainText("אלה שורות אמיתיות מהתרגום.");
  await expectOnlyHebrew(main);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

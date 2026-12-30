import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";

export const useHebrew = (context: BrowserContext, url: string) =>
  context.addCookies([{ name: "targem_language", value: "he", url }]);

/** English words that belong in Hebrew text as they are. */
const ALLOWED = /\b(Targem|Stremio|Addons|API|AI|ChatGPT|Claude|Gemini|OpenAI|Anthropic|Terminal|Windows|Command Prompt|Enter)\b/g;

/** Fails on English that was left behind. Names are isolated, and addresses and logs are marked, so they do not count. */
export async function expectOnlyHebrew(part: Locator) {
  const text = await part.evaluate((element) => {
    const copy = element.cloneNode(true) as HTMLElement;
    for (const other of copy.querySelectorAll('bdi, [dir="ltr"], [dir="auto"], a[href^="mailto:"], svg')) other.remove();
    const texts = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (texts.nextNode()) found.push(texts.currentNode.textContent ?? "");
    return found.join(" ");
  });
  const rest = text.replace(/\u2068[^\u2069]*\u2069/g, "").replace(/\S+@\S+/g, "").replace(ALLOWED, "");
  expect(rest.match(/[A-Za-z]+/g) ?? []).toEqual([]);
}

export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

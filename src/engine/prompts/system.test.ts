import { expect, it } from "vitest";
import { analyzePrompt } from "./analyze";
import { systemFor } from "./source-language";
import { translatePrompt } from "./translate";

it.each([analyzePrompt, translatePrompt])("leaves the instructions for an episode as they are", (prompt) => {
  expect(systemFor(prompt, { lang: "eng" })).toBe(prompt.text);
  expect(systemFor(prompt, { lang: "eng", isMovie: false })).toBe(prompt.text);
  expect(systemFor(prompt, { lang: "jpn" })).not.toContain("movie");
});

it("ends with a note for a movie, after the one about the language", () => {
  const english = systemFor(translatePrompt, { lang: "eng", isMovie: true });
  expect(english.startsWith(`${translatePrompt.text}\n\nThis is a movie, not an episode`)).toBe(true);
  const japanese = systemFor(translatePrompt, { lang: "jpn", isMovie: true });
  expect(japanese.indexOf("The source is Japanese")).toBeGreaterThan(0);
  expect(japanese.indexOf("This is a movie")).toBeGreaterThan(japanese.indexOf("The source is Japanese"));
});

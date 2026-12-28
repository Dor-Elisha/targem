import { expect, it } from "vitest";
import { glossary } from "@tests/fixtures/episode";
import { mergeGlossary, type GlossaryAdditions } from "./glossary";

const additions = (changes: Partial<GlossaryAdditions>): GlossaryAdditions => ({ characters: [], terms: [], ...changes });

it("adds new entries that still wait for approval", () => {
  const merged = mergeGlossary(
    glossary,
    additions({
      characters: [{ source: "Tomas", hebrew: "תומאס", gender: "m", notes: "" }],
      terms: [{ source: "tide bell", hebrew: "פעמון הגאות" }],
    }),
  );
  expect(merged.glossary.characters.at(-1)).toMatchObject({ source: "Tomas", approved: false });
  expect(merged.glossary.terms.at(-1)).toMatchObject({ source: "tide bell", approved: false });
  expect(merged.added).toEqual(["Tomas: תומאס", "tide bell: פעמון הגאות"]);
  expect(merged.conflicts).toEqual([]);
});

it("keeps an existing entry and reports what disagrees with it", () => {
  const merged = mergeGlossary(
    glossary,
    additions({
      characters: [{ source: "Mira", hebrew: "מירה", gender: "m", notes: "new" }],
      terms: [{ source: "the Lamp", hebrew: "הפנס" }],
    }),
  );
  expect(merged.glossary).toEqual(glossary);
  expect(merged.added).toEqual([]);
  expect(merged.conflicts).toEqual(["Mira: kept מירה (f), not מירה (m)", "the Lamp: kept המנורה, not הפנס"]);
});

it("matches names whatever their case and surrounding spaces", () => {
  const merged = mergeGlossary(glossary, additions({ terms: [{ source: " THE lamp ", hebrew: " המנורה " }] }));
  expect(merged).toEqual({ glossary, added: [], conflicts: [] });
});

it("does not treat an unknown gender as a disagreement", () => {
  const mira = { source: "Mira", hebrew: "מירה", gender: "unknown" as const, notes: "" };
  expect(mergeGlossary(glossary, additions({ characters: [mira] })).conflicts).toEqual([]);
});

it("adds a name once when an episode reports it twice", () => {
  const bell = { source: "bell", hebrew: "פעמון" };
  expect(mergeGlossary(glossary, additions({ terms: [bell, bell] })).added).toEqual(["bell: פעמון"]);
});

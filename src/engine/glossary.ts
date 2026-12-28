import { z } from "zod";

export const genderSchema = z.enum(["m", "f", "mp", "fp", "unknown"]);
export type Gender = z.infer<typeof genderSchema>;

const newCharacter = z.object({ source: z.string(), hebrew: z.string(), gender: genderSchema, notes: z.string() });
const newTerm = z.object({ source: z.string(), hebrew: z.string() });
const approval = { approved: z.boolean() };

export const additionsSchema = z.object({ characters: z.array(newCharacter), terms: z.array(newTerm) });
export const glossarySchema = z.object({
  imdb: z.string(),
  title: z.string(),
  characters: z.array(newCharacter.extend(approval)),
  terms: z.array(newTerm.extend(approval)),
});

export type GlossaryAdditions = z.infer<typeof additionsSchema>;
/** How names and terms of one series are written in Hebrew, in every episode. */
export type Glossary = z.infer<typeof glossarySchema>;
export type GlossaryCharacter = Glossary["characters"][number];
export type GlossaryTerm = Glossary["terms"][number];

type Entry = { source: string; hebrew: string; gender?: Gender };

const keyOf = (entry: Entry) => entry.source.trim().toLowerCase();
const describe = ({ hebrew, gender }: Entry) => (gender ? `${hebrew.trim()} (${gender})` : hebrew.trim());

function disagrees(known: Entry, suggested: Entry): boolean {
  const genderDiffers = suggested.gender !== "unknown" && suggested.gender !== known.gender;
  return known.hebrew.trim() !== suggested.hebrew.trim() || genderDiffers;
}

function mergeEntries<T extends Entry>(current: (T & { approved: boolean })[], suggestions: T[]) {
  const entries = [...current];
  const added: string[] = [];
  const conflicts: string[] = [];
  for (const suggestion of suggestions) {
    const known = entries.find((entry) => keyOf(entry) === keyOf(suggestion));
    if (!known) {
      entries.push({ ...suggestion, approved: false });
      added.push(`${suggestion.source}: ${suggestion.hebrew}`);
    } else if (disagrees(known, suggestion)) {
      conflicts.push(`${known.source}: kept ${describe(known)}, not ${describe(suggestion)}`);
    }
  }
  return { entries, added, conflicts };
}

/** Adds what an episode taught about the series. Entries that already exist always win. */
export function mergeGlossary(
  current: Glossary,
  additions: GlossaryAdditions,
): { glossary: Glossary; added: string[]; conflicts: string[] } {
  const characters = mergeEntries(current.characters, additions.characters);
  const terms = mergeEntries(current.terms, additions.terms);
  return {
    glossary: { ...current, characters: characters.entries, terms: terms.entries },
    added: [...characters.added, ...terms.added],
    conflicts: [...characters.conflicts, ...terms.conflicts],
  };
}

/** Joins what two parts of an episode added. The first spelling of a name wins. */
export function mergeAdditions(first: GlossaryAdditions, next: GlossaryAdditions): GlossaryAdditions {
  const joinEntries = <T extends Entry>(known: T[], more: T[]) => {
    const seen = new Set(known.map(keyOf));
    return [...known, ...more.filter((entry) => !seen.has(keyOf(entry)))];
  };
  return {
    characters: joinEntries(first.characters, next.characters),
    terms: joinEntries(first.terms, next.terms),
  };
}

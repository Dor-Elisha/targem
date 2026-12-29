import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { additionsSchema, type Glossary } from "@/engine/glossary";
import { LANGS, type AlignedCue } from "@/engine/types";

/** Every case is written as an episode with English subtitles. */
export const SOURCE_LANG = "eng";

const categorySchema = z.enum([
  "speaker-gender",
  "addressee-gender",
  "group",
  "name-as-word",
  "glossary-term",
  "wrong-english",
  "split-sentence",
  "unknown-gender",
  "english-original",
]);
const expectationSchema = z.strictObject({
  cue: z.number().int(),
  /** At least one of these must appear. Empty when nothing is required. */
  anyOf: z.array(z.string()),
  noneOf: z.array(z.string()),
});
const writtenCaseSchema = z.strictObject({
  id: z.string(),
  /** Says what kind of series it is, when that matters. */
  title: z.string().optional(),
  characters: additionsSchema.shape.characters.optional(),
  terms: additionsSchema.shape.terms.optional(),
  /** The text of each cue in every language that has one. */
  cues: z.array(z.partialRecord(z.enum(LANGS), z.string())).min(1),
  expect: z.array(expectationSchema).min(1),
});
const caseFileSchema = z.strictObject({ category: categorySchema, cases: z.array(writtenCaseSchema) });

export type EvalCategory = z.infer<typeof categorySchema>;
export type EvalCase = {
  id: string;
  category: EvalCategory;
  glossary: Glossary;
  cues: AlignedCue[];
  expect: z.infer<typeof expectationSchema>[];
};

const CUE_MS = 4000;

const clock = (seconds: number) => `00:00:${String(seconds).padStart(2, "0")},000`;

export function buildCase(category: EvalCategory, written: z.infer<typeof writtenCaseSchema>): EvalCase {
  const { id, title = "Quality check", characters = [], terms = [], expect } = written;
  const cues = written.cues.map(({ eng, ...others }, i): AlignedCue => {
    if (!eng) throw new Error(`${id} has a cue without English`);
    const startMs = i * CUE_MS;
    return {
      index: i + 1,
      startMs,
      endMs: startMs + CUE_MS,
      time: `${clock(startMs / 1000)} --> ${clock(startMs / 1000 + CUE_MS / 1000)}`,
      lines: [eng],
      refs: Object.fromEntries(Object.entries(others).map(([lang, text]) => [lang, [text]])),
    };
  });
  const unknown = expect.find(({ cue }) => !cues.some(({ index }) => index === cue));
  if (unknown) throw new Error(`${id} expects something of cue ${unknown.cue}, which does not exist`);

  const approved = { approved: true };
  const glossary: Glossary = {
    imdb: "tt0000000",
    title,
    characters: characters.map((character) => ({ ...character, ...approved })),
    terms: terms.map((term) => ({ ...term, ...approved })),
  };
  return { id, category, glossary, cues, expect };
}

export async function loadCases(folder: string): Promise<EvalCase[]> {
  const names = (await readdir(folder)).filter((name) => name.endsWith(".json")).sort();
  const files = await Promise.all(names.map((name) => readFile(path.join(folder, name), "utf8")));
  return files.flatMap((text) => {
    const { category, cases } = caseFileSchema.parse(JSON.parse(text));
    return cases.map((written) => buildCase(category, written));
  });
}

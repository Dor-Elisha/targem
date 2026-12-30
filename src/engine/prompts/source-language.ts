import { languageName } from "../render";
import { withMovieNote } from "./movie";
import type { Prompt } from "./prompt";

export const SOURCE_LANGUAGE_VERSION = "1";

const note = (lang: string) => `This episode has no usable English subtitles
- The source is ${languageName(lang)}, marked ${lang.toUpperCase()} and first in every cue. It gives the timing and it is the text to translate. Where these instructions speak of the English, apply them to the source instead.
- Every other language, ENG included, is a reference that may be partial or missing.
- When the source is the language the series was made in, trust it for the meaning. Otherwise it is a translation itself: a reference in the original language decides the meaning where there is one, ENG included, and elsewhere use a low confidence where the languages disagree.
- Write a "meaning" in English. In the additions, "source" is still the name or term as it is usually written in English, so that the glossary also fits episodes that were translated from English.`;

/** The instructions of an agent. They are written for an episode in English, and explain anything else at the end. */
export const systemFor = ({ text }: Prompt, { lang, isMovie }: { lang: string; isMovie?: boolean }): string =>
  withMovieNote(lang === "eng" ? text : `${text}\n\n${note(lang)}`, isMovie);

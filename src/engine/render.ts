import type { Analysis, CueAnalysis } from "./agents/analyze";
import type { HebrewLine } from "./file-rules";
import type { Gender } from "./glossary";
import { LANGS, type AlignedCue } from "./types";

// These texts are what the agents read. They are compact because every cue is sent several times.

const LINE_SEPARATOR = " | ";

const languages = new Intl.DisplayNames("en", { type: "language" });
/** Codes that only the subtitle library uses. */
const LIBRARY_LANGUAGES: Record<string, string> = {
  pob: "Brazilian Portuguese",
  zht: "Traditional Chinese",
  zhe: "Chinese",
  zhc: "Chinese",
};
export function languageName(lang: string): string {
  try {
    return LIBRARY_LANGUAGES[lang] ?? languages.of(lang) ?? lang;
  } catch {
    // The library also holds codes that are not in any standard, and empty ones.
    return lang || "unknown language";
  }
}

export function clock(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(tenths / 600))}:${pad(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
}

/** One line for each cue: number, start time and the text in every language, the source `lang` first. */
export function renderCues(cues: AlignedCue[], lang: string): string {
  const references = LANGS.filter((reference) => reference !== lang);
  const label = (code: string, lines: string[]) => `${code.toUpperCase()} ${lines.join(LINE_SEPARATOR)}`;
  return cues
    .map((cue) => {
      const others = references.flatMap((reference) => {
        const lines = cue.refs[reference];
        return lines ? [label(reference, lines)] : [];
      });
      return `#${cue.index} ${clock(cue.startMs)} ${[label(lang, cue.lines), ...others].join(" / ")}`;
    })
    .join("\n");
}

export function renderHebrew(lines: HebrewLine[]): string {
  return lines.map((line) => `#${line.cue} ${line.lines.join(LINE_SEPARATOR)}`).join("\n");
}

function renderPerson(role: string, name: string | null, gender: Gender): string[] {
  if (!name && gender === "unknown") return [];
  return [`${role} ${name ?? "someone"} (${gender})`];
}

function renderCueAnalysis(cue: CueAnalysis): string {
  const facts = [
    ...renderPerson("from", cue.speaker, cue.speakerGender),
    ...renderPerson("to", cue.addressee, cue.addresseeGender),
    ...(cue.about ? [`about ${cue.about}`] : []),
    ...(cue.confidence === "low" ? ["low confidence"] : []),
    ...(cue.meaning ? [`really means: ${cue.meaning}`] : []),
  ];
  return `#${cue.cue} ${facts.join("; ") || "nothing known"}`;
}

export function renderAnalysis({ originalLanguage, sourceIsOriginal, scenes, cues }: Analysis): string {
  const header = originalLanguage
    ? [`Original language: ${languageName(originalLanguage)}`]
    : sourceIsOriginal
      ? ["The source is in the original language."]
      : [];
  const body = scenes.flatMap(({ first, last, summary }, i) => [
    `Scene ${i + 1} (cues ${first}-${last}): ${summary}`,
    ...cues.filter(({ cue }) => cue >= first && cue <= last).map(renderCueAnalysis),
  ]);
  return [...header, ...body].join("\n");
}

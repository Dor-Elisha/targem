import type { Analysis, CueAnalysis } from "@/engine/agents/analyze";
import type { TranslatedCue } from "@/engine/agents/translate";
import type { Glossary } from "@/engine/glossary";
import type { AlignedCue, Cue } from "@/engine/types";
import { twentyCues } from "./cues";

export const glossary: Glossary = {
  imdb: "tt1000001",
  title: "Quiet Harbor",
  characters: [{ source: "Mira", hebrew: "מירה", gender: "f", notes: "The lighthouse keeper", approved: true }],
  terms: [{ source: "the Lamp", hebrew: "המנורה", approved: true }],
};

export const alignedCues: AlignedCue[] = twentyCues.map((cue) => ({ ...cue, refs: {} }));

const cueAnalysis = (cue: number): CueAnalysis => ({
  cue,
  speaker: "Mira",
  addressee: null,
  about: null,
  speakerGender: "f",
  addresseeGender: "unknown",
  confidence: "high",
  meaning: null,
});

/** An analysis that covers every cue, split into scenes that end at the given cues. */
export function analysisOf(cues: Cue[], sceneEnds: number[] = [cues.length]): Analysis {
  return {
    originalLanguage: "jpn",
    scenes: sceneEnds.map((last, i) => ({ first: (sceneEnds[i - 1] ?? 0) + 1, last, summary: `Scene ${i + 1}` })),
    cues: cues.map((cue) => cueAnalysis(cue.index)),
    additions: { characters: [], terms: [] },
  };
}

/** A finished translation of the cues from `first` to `last`. */
export function hebrewFor(first: number, last: number): TranslatedCue[] {
  return Array.from({ length: last - first + 1 }, (_, i) => ({
    cue: first + i,
    lines: [`שורה ${first + i}`],
    confidence: "high",
    note: null,
  }));
}

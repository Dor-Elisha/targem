export type EpisodeRef = { imdb: string; season: number; episode: number };

export type Cue = {
  /** 1-based position in the file; the file's own numbering is ignored. */
  index: number;
  /** The original timing line, copied unchanged into the Hebrew file. */
  time: string;
  startMs: number;
  endMs: number;
  lines: string[];
};

export const LANGS = ["eng", "jpn", "ara", "por", "pob", "fra", "spa", "hin"] as const;
export type Lang = (typeof LANGS)[number];

export type AlignedCue = Cue & { refs: Partial<Record<Lang, string[]>> };

import { MIN_CUES, SourceLibrary, type LocatedFiles } from "@/engine/agents/locate";
import type { SubtitleFile, SubtitleSource } from "@/engine/ports";
import { clock, languageName } from "@/engine/render";
import type { Cue, VideoRef } from "@/engine/types";
import { isMovie, type Video } from "@/engine/video";
import { clean } from "@/terminal/clean";
import { asData, count, Explained } from "./tools";

const SAMPLES = 5;
const LISTED_PER_LANGUAGE = 8;
const TRIES = 2;
/** Agents write the id into a command, so one with anything else in it is left out. */
const SAFE_ID = /^[\w.-]+$/;

const filesOf = ({ listedFiles }: SourceLibrary) => listedFiles.filter(({ id }) => SAFE_ID.test(id));
const isEnglish = ({ lang }: SubtitleFile) => lang === "eng";

/** What is in a file, or null when it cannot be downloaded. A failure may be temporary, so it is tried twice. */
async function look(library: SourceLibrary, id: string): Promise<string | null> {
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      // The caller marks everything as data at once.
      return (await library.inspect(id)).replace(/<\/?subtitle_data>\n?/g, "");
    } catch {
      // The next attempt, or the null below, is the answer.
    }
  }
  return null;
}

/** Shows whether a file covers the whole video. */
function endOf(cues: Cue[]): string {
  const last = cues.at(-1);
  return last ? `The last line ends at ${clock(last.endMs).slice(0, 5)}. ` : "";
}

/** The files at one position, with samples of those that are most likely to be used. */
export async function describeFiles(source: SubtitleSource, at: VideoRef): Promise<string> {
  const library = new SourceLibrary(source);
  await library.listSubtitles(at);
  const files = filesOf(library);
  if (files.length === 0) {
    return isMovie(at) ? "There are no subtitles for this movie." : `There are no subtitles at season ${at.season} episode ${at.episode}.`;
  }

  const byLanguage = Map.groupBy(files, ({ lang }) => lang);
  const lists = [...byLanguage].map(([lang, group]) => {
    const names = group.slice(0, LISTED_PER_LANGUAGE).map(({ id, fileName }) => `  ${id} · ${clean(fileName) || "no name"}`);
    const rest = group.length > LISTED_PER_LANGUAGE ? [`  and ${group.length - LISTED_PER_LANGUAGE} more`] : [];
    return [clean(`${languageName(lang)} (${lang})`), ...names, ...rest].join("\n");
  });

  const sample = async (chosen: SubtitleFile[]) => {
    const looks = await Promise.all(chosen.slice(0, SAMPLES).map(async ({ id }) => ({ id, text: await look(library, id) })));
    return looks.map(({ id, text }) => `File ${id}: ${text === null ? "could not be downloaded." : `${endOf(library.chosen(id))}${text}`}`);
  };
  const samples = await sample(files.filter(isEnglish));
  const hasEnglish = files.some((file) => isEnglish(file) && library.chosen(file.id).length >= MIN_CUES);
  if (!hasEnglish) samples.push(...(await sample(files.filter(({ lang }) => lang !== "eng" && lang !== "heb"))));
  return asData([...lists, ...samples].join("\n\n"));
}

type FileChoice = { fileId: string; at: VideoRef; isEnglishWrong: boolean };

/** Applies the rules of the app to a file that an agent chose. */
export async function chooseFile(source: SubtitleSource, video: Video, choice: FileChoice): Promise<LocatedFiles> {
  const { fileId, at } = choice;
  const library = new SourceLibrary(source);
  await library.listSubtitles(at);
  const chosen = filesOf(library).find(({ id }) => id === fileId);
  const english = filesOf(library).filter(isEnglish).slice(0, SAMPLES);
  if (chosen && chosen.lang !== "heb") {
    if ((await look(library, fileId)) === null) throw new Explained(`File ${fileId} could not be downloaded. Choose another one.`);
    if (!isEnglish(chosen)) await Promise.all(english.map(({ id }) => look(library, id)));
  }
  const problem = library.problemWith({
    outcome: "found",
    explanation: "",
    source: at,
    kitsuId: null,
    fileId,
    evidence: "unverified",
  });
  if (problem) throw new Explained(problem);

  const usable = english.filter(({ id }) => library.chosen(id).length >= MIN_CUES);
  if (chosen && !isEnglish(chosen) && usable.length > 0 && !choice.isEnglishWrong) {
    const ids = usable.map(({ id }) => id).join(", ");
    throw new Explained(
      `There is English here: ${ids}. Use it, or add --english-is-wrong when ${count(usable.length, "file")} from this list belong to another ${isMovie(at) ? "movie" : "episode"}.`,
    );
  }
  return {
    located: {
      ...video,
      source: at,
      kitsuId: null,
      fileId,
      fileName: library.nameOf(fileId),
      lang: library.languageOf(fileId),
      evidence: { status: "unverified", detail: "Chosen by an agent" },
    },
    base: library.chosen(fileId),
    refs: await library.references(fileId),
  };
}

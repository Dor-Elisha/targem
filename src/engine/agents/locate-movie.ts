import { z } from "zod";
import { RunStopped } from "../errors";
import type { AgentContext, SubtitleFile, SubtitleSource } from "../ports";
import { locateMoviePrompt } from "../prompts/locate-movie";
import { defineTool, runToolAgent } from "../tool-agent";
import type { Movie } from "../video";
import { LIBRARY_IS_DOWN, SourceLibrary, type LocatedFiles } from "./locate";

const MAX_STEPS = 12;
const MAX_TOKENS = 8000;
/** A known movie has files by the hundred. The best ones come first in every language. */
const FILES_PER_LANGUAGE = 12;

const choice = z.object({
  outcome: z.enum(["found", "no_match", "no_subtitles"]),
  explanation: z.string(),
  fileId: z.string().nullable(),
  evidence: z.enum(["confirmed", "unverified"]).nullable(),
});

/** The files the agent may choose from, one in a line. */
function describe(files: SubtitleFile[]): string {
  const shown = new Map<string, number>();
  const best = files.filter(({ lang }) => {
    const before = shown.get(lang) ?? 0;
    shown.set(lang, before + 1);
    return before < FILES_PER_LANGUAGE;
  });
  return best.map(({ id, lang, fileName }) => JSON.stringify({ fileId: id, lang, fileName })).join("\n");
}

/** Finds the subtitle file to translate a movie from. A movie has one position in the library, so there is nothing to search for. */
export async function locateMovie(ctx: AgentContext, source: SubtitleSource, { title, target }: Movie): Promise<LocatedFiles> {
  const library = new SourceLibrary(source);
  await library.listSubtitles(target).catch((error: unknown) => {
    console.error("The subtitles of the movie could not be listed:", error);
    throw new RunStopped("provider_error", LIBRARY_IS_DOWN);
  });
  const files = library.listedFiles.filter(({ lang }) => lang !== "heb");
  if (files.length === 0) {
    const message =
      library.listedFiles.length === 0
        ? "This movie has no subtitles to translate from yet."
        : "This movie has subtitles in Hebrew only, so there is nothing to translate from.";
    throw new RunStopped("no_subtitles", message);
  }

  // The description only helps to recognise the movie, so the search goes on without it.
  const info = await source.movieInfo(target.imdb).catch(() => null);
  const request = JSON.stringify({ title, imdb: target.imdb, year: target.year, description: info?.description ?? null });
  const { outcome, explanation, fileId, evidence } = await runToolAgent(ctx, {
    agent: "locate",
    system: locateMoviePrompt.text,
    input: `Find subtitles to translate from for this movie:\n${request}\n<subtitle_data>\n${describe(files)}\n</subtitle_data>`,
    maxSteps: MAX_STEPS,
    maxTokens: MAX_TOKENS,
    tools: [
      defineTool({
        name: "inspect_subtitle",
        description: "Shows the start and end of a listed file, its length and its agreement with other languages.",
        schema: z.object({ fileId: z.string() }),
        run: ({ fileId }) => library.inspect(fileId),
      }),
    ],
    submit: {
      name: "submit_choice",
      description: 'Ends the search. For "no_match" and "no_subtitles", unknown fields are null.',
      schema: choice,
      check: (value) => {
        if (value.outcome === "found" && (!value.fileId || !value.evidence)) {
          return 'The outcome "found" needs a fileId and evidence.';
        }
        return library.problemWith({ ...value, source: target, kitsuId: null });
      },
    },
  });

  if (outcome !== "found") {
    throw library.isUnreachable ? new RunStopped("provider_error", LIBRARY_IS_DOWN) : new RunStopped(outcome, explanation);
  }
  if (!fileId || !evidence) throw new Error("An incomplete choice was accepted");
  return {
    located: {
      title,
      target,
      source: target,
      kitsuId: null,
      fileId,
      fileName: library.nameOf(fileId),
      lang: library.languageOf(fileId),
      evidence: { status: evidence, detail: explanation },
    },
    base: library.chosen(fileId),
    refs: await library.references(fileId),
  };
}

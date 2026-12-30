import type { VideoRef } from "@/engine/types";
import { isSameVideo } from "@/engine/video";
import { subtitleFileName } from "@/lib/subtitles";
import { isAllowedHost } from "./guard";
import type { FinishedFile } from "./run-manager";
import type { Services } from "./services";
import type { Settings } from "./settings";

type Files = Pick<Services, "runs" | "library" | "listFinished">;

async function fromLibrary(target: VideoRef, { library, listFinished }: Files): Promise<FinishedFile | null> {
  const entry = (await listFinished()).find((finished) => isSameVideo(finished, target));
  const srt = entry && (await library?.read(entry));
  return srt ? { entry, srt } : null;
}

/**
 * The library comes first, since a file may have been corrected there. The addon lists a new file only after up to a
 * minute, so until then the file comes from the run that made it.
 */
async function findFile(target: VideoRef, files: Files): Promise<FinishedFile | null> {
  try {
    const stored = await fromLibrary(target, files);
    if (stored) return stored;
  } catch (error) {
    const own = await files.runs.finishedFile(target);
    if (own) return own;
    throw error;
  }
  return files.runs.finishedFile(target);
}

/** A finished file as a download. Without a target the address was not a valid one. */
export async function subtitlesResponse(
  request: Request,
  settings: Settings,
  target: VideoRef | undefined,
  files: Files,
): Promise<Response> {
  if (!isAllowedHost(request, settings)) return new Response(null, { status: 403 });
  if (!files.library || !target) return new Response("Not found", { status: 404 });
  try {
    const file = await findFile(target, files);
    if (!file) return new Response("Not found", { status: 404 });
    return new Response(file.srt, {
      headers: {
        "content-type": "application/x-subrip; charset=utf-8",
        "content-disposition": `attachment; filename="${subtitleFileName(file.entry)}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("The subtitles could not be read:", error instanceof Error ? error.message : "unknown error");
    return new Response("The subtitles could not be read. Try again in a minute.", { status: 502 });
  }
}

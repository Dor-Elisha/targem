import type { VideoRef } from "@/engine/types";
import { isSameVideo } from "@/engine/video";
import { subtitleFileName } from "@/lib/subtitles";
import { isAllowedHost } from "./guard";
import type { Services } from "./services";
import type { Settings } from "./settings";

/** A finished file as a download. Without a target the address was not a valid one. */
export async function subtitlesResponse(
  request: Request,
  settings: Settings,
  target: VideoRef | undefined,
  { library, listFinished }: Pick<Services, "library" | "listFinished">,
): Promise<Response> {
  if (!isAllowedHost(request, settings)) return new Response(null, { status: 403 });
  if (!library || !target) return new Response("Not found", { status: 404 });
  try {
    const entry = (await listFinished()).find((finished) => isSameVideo(finished, target));
    const text = entry && (await library.read(entry));
    if (!text) return new Response("Not found", { status: 404 });
    return new Response(text, {
      headers: {
        "content-type": "application/x-subrip; charset=utf-8",
        "content-disposition": `attachment; filename="${subtitleFileName(entry)}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("The subtitles could not be read:", error instanceof Error ? error.message : "unknown error");
    return new Response("The subtitles could not be read. Try again in a minute.", { status: 502 });
  }
}

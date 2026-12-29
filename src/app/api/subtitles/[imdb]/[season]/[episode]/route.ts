import { isSameEpisode } from "@/engine/episode";
import { subtitleFileName } from "@/lib/subtitles";
import { isAllowedHost } from "@/server/guard";
import { episodeParams } from "@/server/requests";
import { currentViewer, servicesFor, settings } from "@/server/services";

/** The finished file, for guests and the owner. */
export async function GET(request: Request, { params }: RouteContext<"/api/subtitles/[imdb]/[season]/[episode]">) {
  if (!isAllowedHost(request, settings())) return new Response(null, { status: 403 });
  const target = episodeParams.safeParse(await params);
  const { library, listFinished } = servicesFor(await currentViewer());
  if (!library || !target.success) return new Response("Not found", { status: 404 });
  try {
    const entry = (await listFinished()).find((finished) => isSameEpisode(finished, target.data));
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

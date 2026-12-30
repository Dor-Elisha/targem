import { episodeParams } from "@/server/requests";
import { currentViewer, servicesFor, settings } from "@/server/services";
import { subtitlesResponse } from "@/server/subtitles";

/** The finished file of an episode, for guests and the owner. */
export async function GET(request: Request, { params }: RouteContext<"/api/subtitles/[imdb]/[season]/[episode]">) {
  return subtitlesResponse(request, settings(), episodeParams.safeParse(await params).data, servicesFor(await currentViewer()));
}

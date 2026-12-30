import { movieParams } from "@/server/requests";
import { currentViewer, servicesFor, settings } from "@/server/services";
import { subtitlesResponse } from "@/server/subtitles";

/** The finished file of a movie. */
export async function GET(request: Request, { params }: RouteContext<"/api/subtitles/[imdb]">) {
  return subtitlesResponse(request, settings(), movieParams.safeParse(await params).data, servicesFor(await currentViewer()));
}

import { movieResponse } from "@/server/movies";
import { currentViewer, servicesFor, settings } from "@/server/services";

/** What can be done with a movie, before anything is translated. */
export async function GET(request: Request, { params }: RouteContext<"/api/movies/[imdb]">) {
  return movieResponse(request, settings(), (await params).imdb, servicesFor(await currentViewer()));
}

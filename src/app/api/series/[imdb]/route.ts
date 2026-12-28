import { seasonsResponse } from "@/server/series";
import { currentViewer, servicesFor, settings } from "@/server/services";

export async function GET(request: Request, { params }: RouteContext<"/api/series/[imdb]">) {
  return seasonsResponse(request, settings(), (await params).imdb, servicesFor(await currentViewer()));
}

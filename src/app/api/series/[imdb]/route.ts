import { seasonsResponse } from "@/server/series";
import { demoRun, listUploaded, seriesCatalog } from "@/server/services";

export async function GET(request: Request, { params }: RouteContext<"/api/series/[imdb]">) {
  return seasonsResponse(request, (await params).imdb, seriesCatalog(), listUploaded, demoRun()?.target);
}

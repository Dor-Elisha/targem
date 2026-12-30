import { suggestionsResponse } from "@/server/series";
import { currentViewer, servicesFor, settings } from "@/server/services";

export async function GET(request: Request) {
  const { catalog, movies } = servicesFor(await currentViewer());
  return suggestionsResponse(request, settings(), catalog, movies);
}

import { suggestionsResponse } from "@/server/series";
import { currentViewer, servicesFor, settings } from "@/server/services";

export async function GET(request: Request) {
  return suggestionsResponse(request, settings(), servicesFor(await currentViewer()).catalog);
}

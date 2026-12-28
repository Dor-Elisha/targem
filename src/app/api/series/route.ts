import { suggestionsResponse } from "@/server/series";
import { seriesCatalog } from "@/server/services";

export function GET(request: Request) {
  return suggestionsResponse(request, seriesCatalog());
}

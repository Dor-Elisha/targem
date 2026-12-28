import type { AddonEntry } from "@/engine/ports";
import type { EpisodeRef } from "@/engine/types";
import { groupSeasons, MIN_QUERY_LENGTH, type SeasonsAnswer, type SeriesCatalog } from "@/lib/series";
import { isLocalHost } from "./guard";
import { IMDB_ID } from "./requests";

const MAX_QUERY_LENGTH = 100;

async function read(request: Request, work: () => Promise<unknown>): Promise<Response> {
  if (!isLocalHost(request)) return new Response(null, { status: 403 });
  try {
    return Response.json(await work(), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("The series catalog failed:", error);
    return Response.json({ error: "The series catalog is not responding" }, { status: 502 });
  }
}

export function suggestionsResponse(request: Request, catalog: SeriesCatalog): Promise<Response> {
  return read(request, async () => {
    const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const isUsable = query.length >= MIN_QUERY_LENGTH && query.length <= MAX_QUERY_LENGTH;
    return isUsable ? catalog.suggestSeries(query) : [];
  });
}

/** The marks are a convenience. A run checks the cloud again, so a failure here does not block choosing. */
async function readCloud(listUploaded: () => Promise<AddonEntry[]>): Promise<AddonEntry[] | null> {
  try {
    return await listUploaded();
  } catch (error) {
    console.error("The cloud could not be checked:", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

export async function seasonsResponse(
  request: Request,
  imdb: string,
  catalog: SeriesCatalog,
  listUploaded: () => Promise<AddonEntry[]>,
  only?: EpisodeRef,
): Promise<Response> {
  if (!IMDB_ID.test(imdb)) return new Response(null, { status: 404 });
  return read(request, async (): Promise<SeasonsAnswer> => {
    const [episodes, uploaded] = await Promise.all([catalog.listAllEpisodes(imdb), readCloud(listUploaded)]);
    return {
      seasons: groupSeasons(episodes, { imdb, uploaded: uploaded ?? [], now: new Date(), only }),
      isCloudChecked: uploaded !== null,
    };
  });
}

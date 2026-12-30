import type { LibraryEntry } from "@/engine/ports";
import { suggestTitles, type MovieCatalog, type Suggestion } from "@/lib/movies";
import { groupSeasons, MIN_QUERY_LENGTH, type SeasonsAnswer, type SeriesCatalog } from "@/lib/series";
import { isAllowedHost } from "./guard";
import { IMDB_ID } from "./requests";
import type { Services } from "./services";
import type { Settings } from "./settings";

const MAX_QUERY_LENGTH = 100;

async function read(request: Request, settings: Settings, work: () => Promise<unknown>): Promise<Response> {
  if (!isAllowedHost(request, settings)) return new Response(null, { status: 403 });
  try {
    return Response.json(await work(), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("The series catalog failed:", error);
    return Response.json({ error: "The series catalog is not responding" }, { status: 502 });
  }
}

/** What fits the text of the search. Movies are part of it only where they can be translated. */
export function suggestionsResponse(
  request: Request,
  settings: Settings,
  catalog: SeriesCatalog,
  movies: MovieCatalog | null = null,
): Promise<Response> {
  return read(request, settings, async (): Promise<Suggestion[]> => {
    const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const isUsable = query.length >= MIN_QUERY_LENGTH && query.length <= MAX_QUERY_LENGTH;
    return isUsable ? suggestTitles(query, catalog, movies) : [];
  });
}

/** The marks are a convenience. A run checks the library again, so a failure here does not block choosing. */
async function readFinished(listFinished: () => Promise<LibraryEntry[]>): Promise<LibraryEntry[] | null> {
  try {
    return await listFinished();
  } catch (error) {
    console.error("The finished episodes could not be listed:", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

export async function seasonsResponse(
  request: Request,
  settings: Settings,
  imdb: string,
  { catalog, listFinished, demo }: Pick<Services, "catalog" | "listFinished" | "demo">,
): Promise<Response> {
  if (!IMDB_ID.test(imdb)) return new Response(null, { status: 404 });
  return read(request, settings, async (): Promise<SeasonsAnswer> => {
    const [episodes, finished] = await Promise.all([catalog.listAllEpisodes(imdb), readFinished(listFinished)]);
    return {
      seasons: groupSeasons(episodes, { imdb, finished: finished ?? [], now: new Date(), only: demo?.target }),
      isLibraryChecked: finished !== null,
    };
  });
}

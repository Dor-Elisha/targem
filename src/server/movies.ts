import { checkMovie, type MovieAnswer } from "@/lib/movies";
import { isAllowedHost } from "./guard";
import { movieParams } from "./requests";
import type { Services } from "./services";
import type { Settings } from "./settings";

/** Says what can be done with a movie. Where movies cannot be translated, there is nothing to ask about. */
export async function movieResponse(
  request: Request,
  settings: Settings,
  imdb: string,
  { movies, listFinished }: Pick<Services, "movies" | "listFinished">,
): Promise<Response> {
  if (!isAllowedHost(request, settings)) return new Response(null, { status: 403 });
  const target = movieParams.safeParse({ imdb });
  if (!movies || !target.success) return new Response(null, { status: 404 });
  const answer: MovieAnswer = { status: await checkMovie(target.data, { movies, listFinished }) };
  return Response.json(answer, { headers: { "cache-control": "no-store" } });
}

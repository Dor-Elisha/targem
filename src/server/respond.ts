import { isOwnPost } from "./guard";
import type { StartResult } from "./run-manager";

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const problem = (status: number, error: string, extra: object = {}) => Response.json({ error, ...extra }, { status });

/** Checks a request that starts work, runs it and turns the result into a response. */
export async function handleRunRequest<T>(
  request: Request,
  parse: (body: unknown) => Parsed<T>,
  begin: (value: T) => Promise<StartResult>,
  successStatus: number,
): Promise<Response> {
  if (!isOwnPost(request)) return problem(403, "This request did not come from the app");
  const parsed = parse(await request.json().catch(() => null));
  if (!parsed.ok) return problem(400, parsed.error);
  try {
    const result = await begin(parsed.value);
    if (result.ok) return Response.json({ id: result.id }, { status: successStatus });
    const { activeId } = result;
    return problem(409, activeId ? "Another episode is being translated" : "This run cannot be resumed", { activeId });
  } catch (error) {
    // The only expected failure here is a missing setting, whose message has no values in it.
    console.error("The run could not start:", error);
    const isSetting = error instanceof Error && /^(Missing settings|ADDON_URL)/.test(error.message);
    return problem(500, isSetting ? error.message : "The run could not start. The details are in the server log.");
  }
}

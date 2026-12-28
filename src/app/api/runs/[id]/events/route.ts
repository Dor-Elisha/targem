import { toVisibleEvent, type RunUpdate } from "@/lib/run-view";
import { isAllowedHost } from "@/server/guard";
import { currentViewer, servicesForRun, settings } from "@/server/services";

/** The events after those the page already has. The page asks again while the run is active. */
export async function GET(request: Request, { params }: RouteContext<"/api/runs/[id]/events">) {
  if (!isAllowedHost(request, settings())) return new Response(null, { status: 403 });
  const { id } = await params;
  const { runs } = servicesForRun(await currentViewer(), id);
  const from = Number(new URL(request.url).searchParams.get("from") ?? 0);
  // The status is read first, so a run that ends in between is asked about once more.
  const run = await runs.get(id);
  if (!run) return new Response(null, { status: 404 });
  const events = await runs.events(id, Number.isSafeInteger(from) && from >= 0 ? from : 0);
  const update: RunUpdate = { events: events.map(toVisibleEvent), isRunning: run.status === "running" };
  return Response.json(update, { headers: { "cache-control": "no-store" } });
}

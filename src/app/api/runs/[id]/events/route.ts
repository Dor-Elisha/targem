import { isLocalHost } from "@/server/guard";
import { runManager } from "@/server/services";

/** Where to continue: after the last event the browser received, or at `?from=` on a first connection. */
function startPosition(request: Request): number {
  const last = request.headers.get("last-event-id");
  const position = last === null ? Number(new URL(request.url).searchParams.get("from") ?? 0) : Number(last) + 1;
  return Number.isSafeInteger(position) && position >= 0 ? position : 0;
}

export async function GET(request: Request, { params }: RouteContext<"/api/runs/[id]/events">) {
  if (!isLocalHost(request)) return new Response(null, { status: 403 });
  const { id } = await params;
  if (!(await runManager().get(id))) return new Response(null, { status: 404 });

  const events = runManager().follow(id, startPosition(request));
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await events.next();
      if (done) {
        controller.enqueue(encoder.encode("event: end\ndata: {}\n\n"));
        controller.close();
      } else {
        controller.enqueue(encoder.encode(`id: ${value.id}\ndata: ${JSON.stringify(value.event)}\n\n`));
      }
    },
    cancel() {
      void events.return(undefined);
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
  });
}

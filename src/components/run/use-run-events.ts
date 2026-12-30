"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getJson, RequestFailed } from "@/lib/get-json";
import type { RunDetails, RunUpdate, VisibleEvent } from "@/lib/run-view";

const POLL_MS = 1_500;
/** After a failed request, such as a phone that lost its connection. */
const RETRY_MS = 5_000;

/** Follows a run while it is active, continuing from the events the page was rendered with. */
export function useRunEvents(run: RunDetails, initialEvents: VisibleEvent[]): VisibleEvent[] {
  const router = useRouter();
  const [events, setEvents] = useState(initialEvents);
  const [from] = useState(initialEvents.length);
  const isRunning = run.status === "running";

  useEffect(() => {
    if (!isRunning) return;
    const controller = new AbortController();
    const { signal } = controller;
    let next = from;
    let timer: ReturnType<typeof setTimeout>;

    async function ask() {
      let delay = POLL_MS;
      try {
        const update = await getJson<RunUpdate>(`/api/runs/${run.id}/events?from=${next}`, signal);
        const start = next;
        next += update.events.length;
        if (update.events.length > 0) setEvents((known) => [...known.slice(0, start), ...update.events]);
        if (!update.isRunning) {
          // The refreshed page ends this effect, unless the run was resumed in the meantime.
          delay = RETRY_MS;
          router.refresh();
        }
      } catch (error) {
        // This viewer may no longer see the run, for example because an invite was revoked. The page says so.
        if (error instanceof RequestFailed && error.status === 404) return router.refresh();
        delay = RETRY_MS;
      }
      if (!signal.aborted) timer = setTimeout(ask, delay);
    }
    void ask();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [isRunning, run.id, from, router]);

  return events;
}

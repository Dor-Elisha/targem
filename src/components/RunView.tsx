"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ComponentProps } from "react";
import { episodeName } from "@/engine/episode";
import { getJson, RequestFailed } from "@/lib/get-json";
import type { RunDetails, RunUpdate, VisibleEvent } from "@/lib/run-view";
import { Corrections } from "./Corrections";
import { readProgress } from "@/lib/progress";
import { ResumeForm } from "./ResumeForm";
import { RunReport } from "./RunReport";
import { RunStatusText, statusLabel } from "./RunStatusText";
import { StepItem, stepNames } from "./StepItem";
import { SubtitleActions } from "./SubtitleActions";

const POLL_MS = 1_500;
/** After a failed request, such as a phone that lost its connection. */
const RETRY_MS = 5_000;

/** Follows a run while it is active, continuing from the events the page was rendered with. */
function useRunEvents(run: RunDetails, initialEvents: VisibleEvent[]): VisibleEvent[] {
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

type RunViewProps = {
  run: RunDetails;
  initialEvents: VisibleEvent[];
  isDemo: boolean;
  /** False when this viewer may not continue the run even though it stopped. */
  canResume: boolean;
  addon: ComponentProps<typeof SubtitleActions>["addon"];
};

export function RunView({ run, initialEvents, isDemo, canResume, addon }: RunViewProps) {
  const { steps, corrections } = readProgress(useRunEvents(run, initialEvents));
  const working = steps.find((step) => step.status === "working");
  const isFinished = run.stop?.reason === "already_uploaded";
  const hasStopped = run.status === "interrupted" || (run.status === "stopped" && !isFinished);
  const hasFile = !isDemo && (run.status === "uploaded" || isFinished);

  return (
    <>
      <h1 className="text-3xl font-semibold break-words">{episodeName(run)}</h1>
      <p className="mt-2">
        <RunStatusText run={run} />
      </p>
      {isDemo && (
        <p className="mt-2 text-sm text-muted">
          Demo: a recording of a real run, played in about 40 seconds instead of 4 minutes. The times inside the steps are the real ones.
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {run.status === "running" && working ? `${stepNames[working.name]} started` : `Status: ${statusLabel(run)}`}
      </p>

      {run.stop && <p className={`mt-6 border-s-4 ps-4 break-words ${isFinished ? "border-good" : "border-bad"}`}>{run.stop.message}</p>}
      {run.status === "interrupted" && (
        <p className="mt-6 border-s-4 border-bad ps-4">This run was cut off before it ended.</p>
      )}
      {hasStopped && canResume && <ResumeForm runId={run.id} />}
      {hasFile && <SubtitleActions episode={run.target} addon={addon} />}

      <ol aria-label="Steps" className="mt-8 divide-y divide-line rounded-md border border-line bg-surface">
        {steps.map((step) => (
          <StepItem key={step.name} step={step} />
        ))}
      </ol>

      <Corrections corrections={corrections} />
      {run.summary && <RunReport summary={run.summary} />}
    </>
  );
}

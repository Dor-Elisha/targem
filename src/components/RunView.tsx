"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";
import { Corrections } from "./Corrections";
import { readProgress } from "./progress";
import { ResumeForm } from "./ResumeForm";
import { RunReport } from "./RunReport";
import { RunStatusText } from "./RunStatusText";
import { StepItem, stepNames } from "./StepItem";

/** Follows a run while it is active, continuing from the events the page was rendered with. */
function useRunEvents(run: RunRecord, initialEvents: RunEvent[]): RunEvent[] {
  const router = useRouter();
  const [events, setEvents] = useState(initialEvents);
  const [from] = useState(initialEvents.length);
  const isRunning = run.status === "running";

  useEffect(() => {
    if (!isRunning) return;
    const stream = new EventSource(`/api/runs/${run.id}/events?from=${from}`);
    stream.onmessage = (message: MessageEvent<string>) => {
      const position = Number(message.lastEventId);
      const event = JSON.parse(message.data) as RunEvent;
      setEvents((known) => (position < known.length ? known : [...known, event]));
    };
    stream.addEventListener("end", () => {
      stream.close();
      router.refresh();
    });
    return () => stream.close();
  }, [isRunning, run.id, from, router]);

  return events;
}

export function RunView({ run, initialEvents }: { run: RunRecord; initialEvents: RunEvent[] }) {
  const { steps, corrections, spentUsd } = readProgress(useRunEvents(run, initialEvents));
  const working = steps.find((step) => step.status === "working");
  const isInCloud = run.stop?.reason === "already_uploaded";
  const canResume = run.status === "interrupted" || (run.status === "stopped" && !isInCloud);

  return (
    <>
      <h1 className="text-3xl font-semibold break-words">{run.input}</h1>
      <p className="mt-2 flex flex-wrap gap-x-6">
        <RunStatusText run={run} />
        <span data-testid="cost" className="text-muted tabular-nums">
          ${spentUsd.toFixed(2)} of ${run.capUsd.toFixed(2)}
        </span>
      </p>
      <p aria-live="polite" className="sr-only">
        {run.status === "running" && working ? `${stepNames[working.name]} started` : `Run ${run.status}`}
      </p>

      {run.stop && <p className={`mt-6 border-s-4 ps-4 break-words ${isInCloud ? "border-good" : "border-bad"}`}>{run.stop.message}</p>}
      {run.status === "interrupted" && (
        <p className="mt-6 border-s-4 border-bad ps-4">The app closed before this run ended.</p>
      )}
      {canResume && <ResumeForm runId={run.id} capUsd={run.capUsd} needsHigherCap={run.stop?.reason === "budget"} />}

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

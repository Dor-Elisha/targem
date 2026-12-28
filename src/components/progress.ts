import { STEPS, type StepName } from "@/engine/types";
import type { VisibleEvent } from "@/lib/run-view";

export type StepStatus = "waiting" | "working" | "done" | "stopped";
export type Activity = Extract<VisibleEvent, { type: "model_call" | "tool_call" | "review" }>;
export type StepProgress = { name: StepName; status: StepStatus; summary: string | null; activity: Activity[] };
export type Correction = { cue: number; kind: string; reason: string | null; before: string[]; after: string[] };
export type Progress = { steps: StepProgress[]; corrections: Correction[] };

/** Turns the event log of a run into what the page shows. */
export function readProgress(events: VisibleEvent[]): Progress {
  const steps = STEPS.map((name): StepProgress => ({ name, status: "waiting", summary: null, activity: [] }));
  const corrections: Correction[] = [];
  let issues = new Map<number, { kind: string; reason: string }>();
  let current: StepProgress | undefined;

  for (const event of events) {
    switch (event.type) {
      case "step":
        current = steps.find((step) => step.name === event.step);
        if (current) {
          current.status = event.status === "started" ? "working" : "done";
          current.summary = event.summary ?? null;
        }
        if (event.status === "started") issues = new Map();
        break;
      case "model_call":
      case "tool_call":
        current?.activity.push(event);
        break;
      case "review":
        issues = new Map(event.issues.map((issue) => [issue.cue, issue]));
        current?.activity.push(event);
        break;
      case "fix": {
        const { cue, before, after } = event;
        const issue = issues.get(cue);
        corrections.push({ cue, kind: issue?.kind ?? "file rules", reason: issue?.reason ?? null, before, after });
        break;
      }
      case "stopped":
        if (current?.status === "working") current.status = "stopped";
        break;
      case "finished":
        break;
    }
  }
  return { steps, corrections };
}

import { STEPS, type StepName } from "@/engine/types";
import type { VisibleEvent } from "./run-view";

export type StepStatus = "waiting" | "working" | "done" | "stopped";
export type Activity = Extract<VisibleEvent, { type: "model_call" | "tool_call" | "review" }>;
export type StepProgress = { name: StepName; status: StepStatus; summary: string | null; startedAt: string | null; activity: Activity[] };
export type Correction = { cue: number; kind: string; reason: string | null; before: string[]; after: string[] };
/** How many scenes are translated, and when the last of them was finished. */
export type Scenes = { done: number; total: number; at: string };
export type Progress = {
  steps: StepProgress[];
  corrections: Correction[];
  /** Null before Translate starts, and in runs stored before scenes were reported. */
  scenes: Scenes | null;
  /** When the last event happened. */
  lastAt: string | null;
};

/** Turns the event log of a run into what the page shows. */
export function readProgress(events: VisibleEvent[]): Progress {
  const steps = STEPS.map((name): StepProgress => ({ name, status: "waiting", summary: null, startedAt: null, activity: [] }));
  const corrections: Correction[] = [];
  let issues = new Map<number, { kind: string; reason: string }>();
  let current: StepProgress | undefined;
  let scenes: Scenes | null = null;

  for (const event of events) {
    switch (event.type) {
      case "step":
        current = steps.find((step) => step.name === event.step);
        if (current) {
          current.status = event.status === "started" ? "working" : "done";
          current.summary = event.summary ?? null;
          if (event.status === "started") current.startedAt = event.at;
        }
        if (event.status === "started") issues = new Map();
        break;
      case "model_call":
      case "tool_call":
        current?.activity.push(event);
        break;
      case "scene":
        if (!scenes || event.done > scenes.done) scenes = { done: event.done, total: event.total, at: event.at };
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
  return { steps, corrections, scenes, lastAt: events.at(-1)?.at ?? null };
}

import type { Progress } from "./progress";

// What the progress screen shows: one agent at a time, and how full the ring around it is.

export const AGENTS = ["locate", "analyze", "translate", "review"] as const;
export type Agent = (typeof AGENTS)[number];
/** Checking the file and saving it are plain code, so no agent stands for them. */
export type Stage = Agent | "saving";

/** The demo plays a run of about four minutes in 40 seconds. */
export const DEMO_PACE = 6;

/** A movie has several times the lines of an episode, so its rings fill more slowly. */
export const MOVIE_PACE = 0.25;

/** How long each agent usually works. Only the speed of the ring depends on it. */
const USUAL_MS: Record<Agent, number> = { locate: 15_000, analyze: 90_000, translate: 100_000, review: 50_000 };

/** An agent that works has not finished, so its ring never looks closed. */
const NEARLY_CLOSED = 0.98;

const stepOf = ({ steps }: Progress, agent: Agent) => steps.find((step) => step.name === agent);
const isDone = (progress: Progress, agent: Agent) => stepOf(progress, agent)?.status === "done";

/** Where a page that just opened should start. */
export function currentStage(progress: Progress): Stage {
  return AGENTS.find((agent) => !isDone(progress, agent)) ?? "saving";
}

/** The stage after `shown`, or null while its agent still works. Goes one at a time, so every ring is seen closing. */
export function nextStage(shown: Stage, progress: Progress): Stage | null {
  if (shown === "saving" || !isDone(progress, shown)) return null;
  return AGENTS[AGENTS.indexOf(shown) + 1] ?? "saving";
}

/** Rises quickly at first, then ever more slowly, and never reaches 1. */
const estimate = (elapsedMs: number, usualMs: number) => 0.92 * (1 - Math.exp((-1.6 * Math.max(0, elapsedMs)) / usualMs));

/** From 0 to 1, and 1 only when the agent is done. Translate follows its scenes, the others the time that passed. */
export function ringOf(agent: Agent, progress: Progress, now: number, pace: number): number {
  const step = stepOf(progress, agent);
  if (step?.status === "done") return 1;
  if (!step?.startedAt || step.status === "waiting") return 0;
  // Between a stop and the first event after it, time stands still.
  const time = step.status === "stopped" && progress.lastAt ? Date.parse(progress.lastAt) : now;
  const since = (at: string) => (time - Date.parse(at)) * pace;
  const { scenes } = progress;
  if (agent !== "translate" || !scenes) return estimate(since(step.startedAt), USUAL_MS[agent]);
  const current = estimate(since(scenes.at), USUAL_MS.translate / scenes.total);
  return Math.min(NEARLY_CLOSED, (scenes.done + current) / scenes.total);
}

"use client";

import { useEffect, useState } from "react";
import type { Progress } from "@/lib/progress";
import { currentStage, nextStage, type Stage } from "@/lib/stage";

/** Long enough to see a ring close before the next agent starts. */
const HOLD_MS = 700;

/** What the page shows. It follows the run one agent at a time, and reaches the end only after the last ring closed. */
export function useStage(progress: Progress, isOver: boolean): Stage | "end" {
  const [stage, setStage] = useState<Stage | "end">(() => (isOver ? "end" : currentStage(progress)));
  // A stopped run was continued.
  if (stage === "end" && !isOver) setStage(currentStage(progress));

  const next = stage === "end" ? null : (nextStage(stage, progress) ?? (isOver ? "end" : null));
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => setStage(next), HOLD_MS);
    return () => clearTimeout(timer);
  }, [next]);
  return stage;
}

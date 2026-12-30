"use client";

import type { ComponentProps, ReactNode } from "react";
import { episodeInWords } from "@/engine/episode";
import { readProgress, type Progress } from "@/lib/progress";
import type { RunDetails, VisibleEvent } from "@/lib/run-view";
import { currentStage, DEMO_PACE, ringOf, type Stage } from "@/lib/stage";
import { AgentPicture, TeamPicture } from "./run/AgentPicture";
import { agentWords } from "./run/agents";
import { DemoEndBody } from "./run/DemoEndBody";
import { ReadyBody } from "./run/ReadyBody";
import { StoppedBody } from "./run/StoppedBody";
import { TeamList } from "./run/TeamList";
import { TechnicalDetails } from "./run/TechnicalDetails";
import { useRunEvents } from "./run/use-run-events";
import { useServerTime } from "./run/use-server-time";
import { useStage } from "./run/use-stage";
import { Screen } from "./Screen";

type RunViewProps = {
  run: RunDetails;
  initialEvents: VisibleEvent[];
  /** The server's time when the page was rendered. */
  renderedAt: number;
  isDemo: boolean;
  /** Someone who can only watch the demo. */
  isVisitor: boolean;
  /** False when this viewer may not continue the run even though it stopped. */
  canResume: boolean;
  addon: ComponentProps<typeof ReadyBody>["addon"];
};

type View = { title: string; note: string; picture: ReactNode; body: ReactNode };

function describe(stage: Stage, { scenes }: Progress): string {
  if (stage === "saving") return "Saving your subtitles";
  if (stage === "translate" && scenes) return `${scenes.done} of ${scenes.total} scenes are done`;
  return agentWords[stage].working;
}

/** A run from start to end: the agents at work, and then the result or the reason it stopped. */
export function RunView({ run, initialEvents, renderedAt, isDemo, isVisitor, canResume, addon }: RunViewProps) {
  const progress = readProgress(useRunEvents(run, initialEvents));
  const isRunning = run.status === "running";
  const now = useServerTime(renderedAt, isRunning);
  const shown = useStage(progress, !isRunning);
  const isFinished = run.stop?.reason === "already_uploaded";

  function working(stage: Stage): View {
    const agent = stage === "saving" ? "review" : stage;
    const ring = ringOf(agent, progress, now, isDemo ? DEMO_PACE : 1);
    return {
      title: "Translating your episode",
      note: describe(stage, progress),
      picture: <AgentPicture agent={agent} ring={ring} />,
      body: (
        <>
          <TeamList stage={stage} ring={ring} />
          {isDemo && <p className="mt-4 text-sm text-muted">This is a recording of a real translation, played faster.</p>}
        </>
      ),
    };
  }

  function ended(): View {
    const note = episodeInWords(run);
    if (run.status !== "uploaded" && !isFinished) {
      const stage = currentStage(progress);
      const agent = stage === "saving" ? "review" : stage;
      const stoppedAt = progress.lastAt ? Date.parse(progress.lastAt) : 0;
      return {
        title: "The translation stopped",
        note,
        picture: <AgentPicture agent={agent} ring={ringOf(agent, progress, stoppedAt, 1)} isOff />,
        body: <StoppedBody run={run} stage={stage} canResume={canResume} />,
      };
    }
    return {
      title: isFinished ? "Already translated" : "Your subtitles are ready",
      note,
      picture: <TeamPicture />,
      body: isDemo ? (
        <DemoEndBody run={run} corrections={progress.corrections} isVisitor={isVisitor} />
      ) : (
        <ReadyBody run={run} addon={addon} />
      ),
    };
  }

  const { title, note, picture, body } = shown === "end" ? ended() : working(shown);
  const announcement = shown === "end" ? title : shown === "saving" ? note : `${agentWords[shown].name}: ${agentWords[shown].working}`;
  return (
    <Screen
      title={title}
      note={note}
      picture={picture}
      action={<TechnicalDetails run={run} progress={progress} isDemo={isDemo} />}
    >
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {body}
    </Screen>
  );
}

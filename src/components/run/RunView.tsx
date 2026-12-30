"use client";

import type { ComponentProps, ReactNode } from "react";
import { Screen } from "@/components/ui/Screen";
import { isMovie, videoInWords } from "@/engine/video";
import { MOVIE_PATIENCE } from "@/lib/movies";
import { readProgress, type Progress } from "@/lib/progress";
import type { RunDetails, VisibleEvent } from "@/lib/run-view";
import { currentStage, DEMO_PACE, MOVIE_PACE, ringOf, type Stage } from "@/lib/stage";
import { AgentPicture, TeamPicture } from "./AgentPicture";
import { DemoEndBody } from "./DemoEndBody";
import { ReadyBody } from "./ReadyBody";
import { StoppedBody } from "./StoppedBody";
import { TeamList } from "./TeamList";
import { TechnicalDetails } from "./TechnicalDetails";
import { wordsOf } from "./agents";
import { useRunEvents } from "./use-run-events";
import { useServerTime } from "./use-server-time";
import { useStage } from "./use-stage";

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

function describe(stage: Stage, { scenes }: Progress, { target }: RunDetails): string {
  if (stage === "saving") return "Saving your subtitles";
  if (stage === "translate" && scenes) return `${scenes.done} of ${scenes.total} scenes are done`;
  return wordsOf(stage, target).working;
}

/** A run from start to end: the agents at work, and then the result or the reason it stopped. */
export function RunView({ run, initialEvents, renderedAt, isDemo, isVisitor, canResume, addon }: RunViewProps) {
  const progress = readProgress(useRunEvents(run, initialEvents));
  const isRunning = run.status === "running";
  const now = useServerTime(renderedAt, isRunning);
  const shown = useStage(progress, !isRunning);
  const pace = isDemo ? DEMO_PACE : isMovie(run.target) ? MOVIE_PACE : 1;
  const isFinished = run.stop?.reason === "already_uploaded";

  function working(stage: Stage): View {
    const agent = stage === "saving" ? "review" : stage;
    const ring = ringOf(agent, progress, now, pace);
    return {
      title: `Translating your ${isMovie(run.target) ? "movie" : "episode"}`,
      note: describe(stage, progress, run),
      picture: <AgentPicture agent={agent} ring={ring} />,
      body: (
        <>
          <TeamList target={run.target} stage={stage} ring={ring} />
          {isMovie(run.target) && <p className="mt-4 text-sm text-muted">{MOVIE_PATIENCE.join(" ")}</p>}
          {isDemo && <p className="mt-4 text-sm text-muted">This is a recording of a real translation, played faster.</p>}
        </>
      ),
    };
  }

  function ended(): View {
    const note = videoInWords(run);
    if (run.status !== "uploaded" && !isFinished) {
      const stage = currentStage(progress);
      const agent = stage === "saving" ? "review" : stage;
      const stoppedAt = progress.lastAt ? Date.parse(progress.lastAt) : 0;
      return {
        title: "The translation stopped",
        note,
        picture: <AgentPicture agent={agent} ring={ringOf(agent, progress, stoppedAt, isDemo ? 1 : pace)} isOff />,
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
  const agent = shown === "end" || shown === "saving" ? null : wordsOf(shown, run.target);
  const announcement = agent ? `${agent.name}: ${agent.working}` : shown === "end" ? title : note;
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

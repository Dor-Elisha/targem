"use client";

import type { ReactNode } from "react";
import { Poster } from "@/components/ui/Poster";
import { Screen } from "@/components/ui/Screen";
import { TextButton } from "@/components/ui/TextButton";
import type { SeasonsAnswer, SeriesSuggestion } from "@/lib/series";
import { EpisodeForm } from "./EpisodeForm";
import { useAnswer } from "./use-answer";

type ChosenSeriesProps = {
  series: SeriesSuggestion;
  canTranslate: boolean;
  action?: ReactNode;
  onChange: () => void;
  children: ReactNode;
};

export function ChosenSeries({ series, canTranslate, action, onChange, children }: ChosenSeriesProps) {
  const { answer, hasFailed, retry } = useAnswer<SeasonsAnswer>(`/api/series/${series.imdb}`);
  const note = (
    <>
      {series.year && <p>{series.year}</p>}
      <p className="mt-1">
        <TextButton look="light" onClick={onChange}>
          Choose another series
        </TextButton>
      </p>
    </>
  );
  return (
    <Screen title={series.name} picture={<Poster src={series.poster} size="large" />} note={note} action={action}>
      {answer && <EpisodeForm series={series} answer={answer} canTranslate={canTranslate} />}
      <div role="status" className="text-lg text-muted">
        {!answer && !hasFailed && <p>Loading seasons…</p>}
        {hasFailed && (
          <p>
            The seasons could not be loaded.{" "}
            <TextButton onClick={retry}>Try again</TextButton>
          </p>
        )}
      </div>
      <div className="mt-9 sm:mt-11">{children}</div>
    </Screen>
  );
}

"use client";

import type { ReactNode } from "react";
import { Poster } from "@/components/ui/Poster";
import { Screen } from "@/components/ui/Screen";
import type { SeriesSuggestion } from "@/lib/series";
import { EpisodeForm } from "./EpisodeForm";
import { useSeasons } from "./use-seasons";

type ChosenSeriesProps = {
  series: SeriesSuggestion;
  canTranslate: boolean;
  action?: ReactNode;
  onChange: () => void;
  children: ReactNode;
};

const linkButton = "min-h-11 font-medium underline underline-offset-4";

export function ChosenSeries({ series, canTranslate, action, onChange, children }: ChosenSeriesProps) {
  const { answer, hasFailed, retry } = useSeasons(series.imdb);
  const note = (
    <>
      {series.year && <p>{series.year}</p>}
      <button type="button" onClick={onChange} className={`mt-1 text-white ${linkButton}`}>
        Choose another series
      </button>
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
            <button type="button" onClick={retry} className={`text-accent ${linkButton}`}>
              Try again
            </button>
          </p>
        )}
      </div>
      <div className="mt-9 sm:mt-11">{children}</div>
    </Screen>
  );
}

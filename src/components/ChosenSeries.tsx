"use client";

import type { SeriesSuggestion } from "@/lib/series";
import { EpisodeForm } from "./EpisodeForm";
import { Poster } from "./Poster";
import { useSeasons } from "./use-seasons";

type ChosenSeriesProps = { series: SeriesSuggestion; canTranslate: boolean; onChange: () => void };

const linkButton = "min-h-11 px-2 text-accent underline underline-offset-4";

export function ChosenSeries({ series, canTranslate, onChange }: ChosenSeriesProps) {
  const { answer, hasFailed, retry } = useSeasons(series.imdb);
  return (
    <div className="mt-8">
      <div className="flex items-center gap-4 rounded-md border border-line bg-surface p-3">
        <Poster src={series.poster} />
        <p className="min-w-0 break-words">
          <span className="font-medium">{series.name}</span>
          <span className="block text-sm text-muted">{series.year}</span>
        </p>
        <button type="button" onClick={onChange} className={`ms-auto ${linkButton}`}>
          Change
        </button>
      </div>
      {answer && <EpisodeForm series={series} answer={answer} canTranslate={canTranslate} />}
      <div role="status" className="text-muted">
        {!answer && !hasFailed && <p className="mt-6">Loading seasons…</p>}
        {hasFailed && (
          <p className="mt-6">
            The seasons could not be loaded.
            <button type="button" onClick={retry} className={linkButton}>
              Try again
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

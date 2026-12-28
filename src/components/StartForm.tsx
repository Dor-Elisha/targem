"use client";

import { useState } from "react";
import type { SeriesSuggestion } from "@/lib/series";
import { ChosenSeries } from "./ChosenSeries";
import { SeriesSearch } from "./SeriesSearch";

type StartFormProps = {
  /** The one episode the demo can play, offered without searching. */
  shortcut?: { label: string; series: SeriesSuggestion };
  /** False when a guest has no episodes left. Finished episodes can still be downloaded. */
  canTranslate: boolean;
};

/** Two stages: find the series, then choose one of its episodes. */
export function StartForm({ shortcut, canTranslate }: StartFormProps) {
  const [series, setSeries] = useState<SeriesSuggestion | null>(null);
  if (series) return <ChosenSeries series={series} canTranslate={canTranslate} onChange={() => setSeries(null)} />;
  return (
    <>
      <SeriesSearch onChoose={setSeries} />
      {shortcut && (
        <p className="text-muted">
          In the demo:
          <button
            type="button"
            onClick={() => setSeries(shortcut.series)}
            className="min-h-11 px-2 text-accent underline underline-offset-4"
          >
            {shortcut.label}
          </button>
        </p>
      )}
    </>
  );
}

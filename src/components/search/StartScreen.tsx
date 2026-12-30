"use client";

import { useState, type ReactNode } from "react";
import { Screen } from "@/components/ui/Screen";
import type { SeriesSuggestion } from "@/lib/series";
import { ChosenSeries } from "./ChosenSeries";
import { SeriesSearch } from "./SeriesSearch";

type StartScreenProps = {
  /** False when a guest has no episodes left. Finished episodes can still be downloaded. */
  canTranslate: boolean;
  /** At the end of the row with the name of the app. */
  action?: ReactNode;
  /** What this viewer sees under the search, and under a chosen series. */
  children: ReactNode;
};

/** Two stages on one page: find the series, then choose one of its episodes. */
export function StartScreen({ canTranslate, action, children }: StartScreenProps) {
  const [series, setSeries] = useState<SeriesSuggestion | null>(null);
  const more = <div className="grid gap-9 sm:gap-11">{children}</div>;
  if (series) {
    return (
      <ChosenSeries series={series} canTranslate={canTranslate} action={action} onChange={() => setSeries(null)}>
        {more}
      </ChosenSeries>
    );
  }
  return (
    <Screen title="Which episode do you want in Hebrew?" note={<SeriesSearch onChoose={setSeries} />} action={action}>
      {more}
    </Screen>
  );
}

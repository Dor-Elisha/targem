"use client";

import { useState } from "react";
import type { SeriesSuggestion } from "@/lib/series";
import { ChosenSeries } from "./ChosenSeries";
import { SeriesSearch } from "./SeriesSearch";

/** Two stages: find the series, then choose one of its episodes. */
export function StartForm() {
  const [series, setSeries] = useState<SeriesSuggestion | null>(null);
  if (!series) return <SeriesSearch onChoose={setSeries} />;
  return <ChosenSeries series={series} onChange={() => setSeries(null)} />;
}

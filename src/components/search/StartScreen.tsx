"use client";

import { useState, type ReactNode } from "react";
import { useText } from "@/components/text/TextProvider";
import { Screen } from "@/components/ui/Screen";
import type { Suggestion } from "@/lib/movies";
import { ChosenMovie } from "./ChosenMovie";
import { ChosenSeries } from "./ChosenSeries";
import { TitleSearch } from "./TitleSearch";

type StartScreenProps = {
  /** False when a guest has no episodes left. Finished episodes can still be downloaded. */
  canTranslate: boolean;
  /** Movies are translated only on a private computer. */
  hasMovies: boolean;
  /** At the end of the row with the name of the app. */
  action?: ReactNode;
  /** What this viewer sees under the search, and under a chosen series. */
  children: ReactNode;
};

/** Two stages on one page: find a title, then choose an episode of a series or see what is known about a movie. */
export function StartScreen({ canTranslate, hasMovies, action, children }: StartScreenProps) {
  const { home } = useText();
  const [chosen, setChosen] = useState<Suggestion | null>(null);
  const more = <div className="grid gap-9 sm:gap-11">{children}</div>;
  if (chosen) {
    const shared = { canTranslate, action, onChange: () => setChosen(null), children: more };
    return chosen.kind === "movie" ? <ChosenMovie movie={chosen} {...shared} /> : <ChosenSeries series={chosen} {...shared} />;
  }
  return (
    <Screen
      title={hasMovies ? home.titleWithMovies : home.title}
      note={<TitleSearch hasMovies={hasMovies} onChoose={setChosen} />}
      action={action}
    >
      {more}
    </Screen>
  );
}

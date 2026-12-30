"use client";

import type { ReactNode } from "react";
import { Poster } from "@/components/ui/Poster";
import { Screen } from "@/components/ui/Screen";
import { TextButton } from "@/components/ui/TextButton";
import type { MovieAnswer, Suggestion } from "@/lib/movies";
import { MovieForm } from "./MovieForm";
import { useAnswer } from "./use-answer";

type ChosenMovieProps = {
  movie: Suggestion;
  canTranslate: boolean;
  action?: ReactNode;
  onChange: () => void;
  children: ReactNode;
};

export function ChosenMovie({ movie, canTranslate, action, onChange, children }: ChosenMovieProps) {
  const { answer, hasFailed, retry } = useAnswer<MovieAnswer>(`/api/movies/${movie.imdb}`);
  const note = (
    <>
      <p>{["Movie", movie.year].filter(Boolean).join(" · ")}</p>
      <p className="mt-1">
        <TextButton look="light" onClick={onChange}>
          Choose something else
        </TextButton>
      </p>
    </>
  );
  return (
    <Screen title={movie.name} picture={<Poster src={movie.poster} size="large" />} note={note} action={action}>
      <div role="status" className="text-lg text-muted">
        {!answer && !hasFailed && <p>Checking which subtitles exist…</p>}
        {hasFailed && (
          <p>
            The subtitles could not be checked. <TextButton onClick={retry}>Try again</TextButton>
          </p>
        )}
      </div>
      {answer && <MovieForm movie={movie} status={answer.status} canTranslate={canTranslate} />}
      <div className="mt-9 sm:mt-11">{children}</div>
    </Screen>
  );
}

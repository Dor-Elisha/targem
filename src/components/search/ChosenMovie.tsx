"use client";

import type { ReactNode } from "react";
import { useText } from "@/components/text/TextProvider";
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
  const text = useText();
  const { answer, hasFailed, retry } = useAnswer<MovieAnswer>(`/api/movies/${movie.imdb}`);
  const note = (
    <>
      <p>{[text.choose.movie, movie.year].filter(Boolean).join(" · ")}</p>
      <p className="mt-1">
        <TextButton look="light" onClick={onChange}>
          {text.choose.somethingElse}
        </TextButton>
      </p>
    </>
  );
  return (
    <Screen title={text.name(movie.name)} picture={<Poster src={movie.poster} size="large" />} note={note} action={action}>
      <div role="status" className="text-lg text-muted">
        {!answer && !hasFailed && <p>{text.choose.checkingMovie}</p>}
        {hasFailed && (
          <p>
            {text.choose.movieFailed} <TextButton onClick={retry}>{text.tryAgain}</TextButton>
          </p>
        )}
      </div>
      {answer && <MovieForm movie={movie} status={answer.status} canTranslate={canTranslate} />}
      <div className="mt-9 sm:mt-11">{children}</div>
    </Screen>
  );
}

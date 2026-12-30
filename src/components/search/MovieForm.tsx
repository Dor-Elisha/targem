"use client";

import { useRouter } from "next/navigation";
import { useText } from "@/components/text/TextProvider";
import { Button } from "@/components/ui/Button";
import { DownloadLink } from "@/components/ui/DownloadLink";
import { RequestError } from "@/components/ui/RequestError";
import { useSend } from "@/components/ui/use-send";
import type { MovieRef } from "@/engine/types";
import { isBlocked, yearOf, type MovieStatus, type Suggestion } from "@/lib/movies";
import { subtitlePath } from "@/lib/subtitles";

type MovieFormProps = { movie: Suggestion; status: MovieStatus; canTranslate: boolean };

/** Says what is known about the subtitles of a movie, and offers the one thing to do next. */
export function MovieForm({ movie, status, canTranslate }: MovieFormProps) {
  const text = useText();
  const router = useRouter();
  const { send, isPending, failure } = useSend<{ id: string }>(({ id }) => router.push(`/runs/${id}`));
  const target: MovieRef = { imdb: movie.imdb, kind: "movie", year: yearOf(movie.year) };
  const notes = text.choose.movieNotes[status];
  const canStart = status !== "finished" && !isBlocked(status);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send("/api/runs", { title: movie.name, target });
      }}
      className="grid gap-3 text-lg sm:text-xl"
    >
      {notes.length > 0 && (
        <div role="status">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
      {canStart && (
        <div className="text-muted">
          {text.run.moviePatience.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      <div className="mt-3">
        {status === "finished" ? (
          <DownloadLink key={subtitlePath(target)} target={target} />
        ) : (
          <Button type="submit" size="big" autoFocus disabled={isPending || !canStart || !canTranslate}>
            {text.translateToHebrew}
          </Button>
        )}
      </div>
      <RequestError failure={failure} />
    </form>
  );
}

import type { ComponentProps } from "react";
import { useText } from "@/components/text/TextProvider";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { isMovie } from "@/engine/video";
import type { RunDetails } from "@/lib/run-view";
import { SubtitleActions } from "./SubtitleActions";

type ReadyBodyProps = { run: RunDetails; addon: ComponentProps<typeof SubtitleActions>["addon"] };

export function ReadyBody({ run, addon }: ReadyBodyProps) {
  const text = useText();
  const { stop, summary, target } = run;
  return (
    <>
      <p className="text-lg text-muted sm:text-xl">{stop ? text.stopped.message(stop) : summary && text.ready.allLines(summary.cues)}</p>
      {summary && summary.evidence.status !== "confirmed" && (
        <p className="mt-2 text-lg sm:text-xl">{text.ready.unconfirmed(target)}</p>
      )}
      {isMovie(target) && summary?.sourceFile && (
        <p className="mt-2 text-lg break-words text-muted sm:text-xl">{text.ready.movieVersion(summary.sourceFile)}</p>
      )}
      <SubtitleActions target={target} addon={addon}>
        <ButtonLink href="/" look="quiet" size="big">
          {text.ready.another(target)}
        </ButtonLink>
      </SubtitleActions>
    </>
  );
}

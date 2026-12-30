import type { ComponentProps } from "react";
import { ButtonLink } from "@/components/ui/ButtonLink";
import type { RunDetails } from "@/lib/run-view";
import { SubtitleActions } from "./SubtitleActions";

type ReadyBodyProps = { run: RunDetails; addon: ComponentProps<typeof SubtitleActions>["addon"] };

export function ReadyBody({ run, addon }: ReadyBodyProps) {
  const { stop, summary, target } = run;
  return (
    <>
      <p className="text-lg text-muted sm:text-xl">{stop ? stop.message : summary && `All ${summary.cues} lines are in Hebrew.`}</p>
      {summary && summary.evidence.status !== "confirmed" && (
        <p className="mt-2 text-lg sm:text-xl">
          Check the first lines, because nothing confirmed that they belong to this episode.
        </p>
      )}
      <SubtitleActions episode={target} addon={addon}>
        <ButtonLink href="/" look="quiet" size="big">
          Translate another episode
        </ButtonLink>
      </SubtitleActions>
    </>
  );
}

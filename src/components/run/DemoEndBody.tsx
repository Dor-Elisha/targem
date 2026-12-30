import { useText } from "@/components/text/TextProvider";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { CONTACT_EMAIL, CONTACT_LINK } from "@/lib/contact";
import { posterOf } from "@/lib/poster";
import type { Correction } from "@/lib/progress";
import type { RunDetails } from "@/lib/run-view";
import { subtitleLines } from "@/lib/subtitle-lines";
import { PlayDemo } from "./PlayDemo";
import { SubtitlePlayer } from "./SubtitlePlayer";

const LINES = 4;

type DemoEndBodyProps = {
  run: RunDetails;
  corrections: Correction[];
  /** False for someone who may translate. For them the same button would start a real translation. */
  isVisitor: boolean;
};

/** The end of the demo: a taste of the result, and whom to ask for more. There is no file to download. */
export function DemoEndBody({ run, corrections, isVisitor }: DemoEndBodyProps) {
  const text = useText();
  return (
    <div className="grid items-start gap-5 sm:grid-cols-[25rem_1fr] sm:gap-9">
      <SubtitlePlayer lines={subtitleLines(corrections, LINES)} poster={posterOf(run.target.imdb)} />
      <div>
        <p className="text-lg leading-snug text-muted">
          {text.ready.demoLines}
          {isVisitor && ` ${text.othersNeedAccess}`}
        </p>
        <div className="mt-5 grid gap-3">
          {isVisitor ? (
            <>
              <ButtonLink href={CONTACT_LINK} size="big">
                {text.requestAccess}
              </ButtonLink>
              <p className="text-center text-sm break-words text-muted">{CONTACT_EMAIL}</p>
              <PlayDemo episode={run} look="quiet" size="big">
                {text.ready.playAgain}
              </PlayDemo>
            </>
          ) : (
            <ButtonLink href="/" size="big">
              {text.ready.translateEpisode}
            </ButtonLink>
          )}
        </div>
      </div>
    </div>
  );
}

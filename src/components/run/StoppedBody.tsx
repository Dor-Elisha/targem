import { ButtonLink } from "@/components/ui/ButtonLink";
import type { RunDetails } from "@/lib/run-view";
import type { Stage } from "@/lib/stage";
import { ResumeForm } from "./ResumeForm";
import { agentWords } from "./agents";

type StoppedBodyProps = { run: RunDetails; stage: Stage; canResume: boolean };

export function StoppedBody({ run, stage, canResume }: StoppedBodyProps) {
  const work = stage === "saving" ? "the subtitles were being saved" : `${agentWords[stage].name} was working`;
  return (
    <>
      <p className="text-lg break-words sm:text-xl">{run.stop ? run.stop.message : `It was cut off while ${work}.`}</p>
      {canResume && stage !== "locate" && (
        <p className="mt-2 text-lg text-muted sm:text-xl">The finished steps are kept, so it continues from there.</p>
      )}
      <div className="mt-6 grid gap-3.5">
        {canResume && <ResumeForm runId={run.id} />}
        <ButtonLink href="/" look="quiet" size="big">
          Choose another episode
        </ButtonLink>
      </div>
    </>
  );
}

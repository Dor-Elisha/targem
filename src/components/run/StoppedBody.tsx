import { useText } from "@/components/text/TextProvider";
import { ButtonLink } from "@/components/ui/ButtonLink";
import type { RunDetails } from "@/lib/run-view";
import type { Stage } from "@/lib/stage";
import { ResumeForm } from "./ResumeForm";

type StoppedBodyProps = { run: RunDetails; stage: Stage; canResume: boolean };

export function StoppedBody({ run, stage, canResume }: StoppedBodyProps) {
  const text = useText();
  const { stopped } = text;
  const cutOff = stage === "saving" ? stopped.cutOffSaving : stopped.cutOff(stage, run.target);
  return (
    <>
      <p className="text-lg break-words sm:text-xl">{run.stop ? stopped.message(run.stop) : cutOff}</p>
      {canResume && stage !== "locate" && (
        <p className="mt-2 text-lg text-muted sm:text-xl">{stopped.kept}</p>
      )}
      <div className="mt-6 grid gap-3.5">
        {canResume && <ResumeForm runId={run.id} />}
        <ButtonLink href="/" look="quiet" size="big">
          {stopped.another(run.target)}
        </ButtonLink>
      </div>
    </>
  );
}

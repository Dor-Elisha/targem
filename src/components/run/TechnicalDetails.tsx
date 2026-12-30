"use client";

import { useId, useRef } from "react";
import { useText } from "@/components/text/TextProvider";
import { TextButton } from "@/components/ui/TextButton";
import type { Progress } from "@/lib/progress";
import type { RunDetails } from "@/lib/run-view";
import { Corrections } from "./Corrections";
import { RunReport } from "./RunReport";
import { StepItem } from "./StepItem";

type TechnicalDetailsProps = { run: RunDetails; progress: Progress; isDemo: boolean };

/** Everything the agents did, for whoever wants to know. It stays closed until it is asked for. */
export function TechnicalDetails({ run, progress, isDemo }: TechnicalDetailsProps) {
  const text = useText();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  return (
    <>
      <TextButton look="plain" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {text.details.title}
      </TextButton>
      <dialog
        ref={dialog}
        aria-labelledby={id}
        // It opens on the side of its button, which is the same in both languages.
        // The panel fills the dialog, so a click on the dialog itself is a click beside it.
        onClick={(event) => event.target === event.currentTarget && close()}
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-canvas text-base text-ink transition-transform duration-300 ease-out backdrop:bg-ink/60 motion-reduce:transition-none sm:w-[36rem] starting:open:translate-x-full"
      >
        <div className="min-h-full px-6 pb-12">
          <div className="sticky top-0 z-10 -mx-6 flex items-center justify-between gap-4 border-b border-line bg-canvas px-6 py-3">
            <h2 id={id} className="text-xl font-bold">
              {text.details.title}
            </h2>
            <div className="px-2 font-semibold">
              <TextButton look="plain" onClick={close}>
                {text.details.close}
              </TextButton>
            </div>
          </div>
          <p className="mt-5 font-semibold break-words">{text.videoShort(run)}</p>
          {isDemo && (
            <p className="mt-1 text-muted">{text.details.demo}</p>
          )}
          {run.stop && text.details.originalMessage && (
            <p className="mt-1 break-words text-muted">
              {text.details.originalMessage}: <bdi>{run.stop.message}</bdi>
            </p>
          )}
          <ol aria-label={text.details.stepList} className="mt-4 divide-y divide-line border-y border-line">
            {progress.steps.map((step) => (
              <StepItem key={step.name} step={step} />
            ))}
          </ol>
          <div className="mt-10 space-y-10 empty:hidden">
            <Corrections corrections={progress.corrections} />
            {run.summary && <RunReport summary={run.summary} />}
          </div>
        </div>
      </dialog>
    </>
  );
}

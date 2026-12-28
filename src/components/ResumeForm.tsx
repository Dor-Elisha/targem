"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "./Button";
import { CapField } from "./CapField";
import { RequestError } from "./RequestError";
import { usePostRun } from "./use-post-run";

type ResumeFormProps = {
  runId: string;
  capUsd: number;
  /** Set when the run reached its cap, so it cannot continue without a higher one. */
  needsHigherCap: boolean;
};

export function ResumeForm({ runId, capUsd, needsHigherCap }: ResumeFormProps) {
  const router = useRouter();
  const [cap, setCap] = useState(String(capUsd));
  const { send, isPending, failure } = usePostRun(() => router.refresh());

  return (
    <form
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send(`/api/runs/${runId}/resume`, { capUsd: Number(cap) });
      }}
    >
      <div className="flex flex-wrap items-center gap-4">
        {needsHigherCap && <CapField value={cap} onChange={setCap} />}
        <Button type="submit" disabled={isPending}>
          Resume
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted">Finished steps are kept and not paid for again.</p>
      <RequestError failure={failure} />
    </form>
  );
}

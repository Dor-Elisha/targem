"use client";

import { useRouter } from "next/navigation";
import { Button } from "./Button";
import { RequestError } from "./RequestError";
import { usePostRun } from "./use-post-run";

export function ResumeForm({ runId }: { runId: string }) {
  const router = useRouter();
  const { send, isPending, failure } = usePostRun(() => router.refresh());

  return (
    <form
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send(`/api/runs/${runId}/resume`, {});
      }}
    >
      <Button type="submit" disabled={isPending}>
        Resume
      </Button>
      <p className="mt-2 text-sm text-muted">Finished steps are kept and not repeated.</p>
      <RequestError failure={failure} />
    </form>
  );
}

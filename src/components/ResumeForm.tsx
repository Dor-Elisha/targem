"use client";

import { useRouter } from "next/navigation";
import { Button } from "./Button";
import { RequestError } from "./RequestError";
import { useSend } from "./use-send";

export function ResumeForm({ runId }: { runId: string }) {
  const router = useRouter();
  const { send, isPending, failure } = useSend(() => router.refresh());

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send(`/api/runs/${runId}/resume`);
      }}
    >
      <Button type="submit" size="big" disabled={isPending}>
        Continue
      </Button>
      <RequestError failure={failure} />
    </form>
  );
}

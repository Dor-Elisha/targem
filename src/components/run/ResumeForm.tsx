"use client";

import { useRouter } from "next/navigation";
import { useText } from "@/components/text/TextProvider";
import { Button } from "@/components/ui/Button";
import { RequestError } from "@/components/ui/RequestError";
import { useSend } from "@/components/ui/use-send";

export function ResumeForm({ runId }: { runId: string }) {
  const text = useText();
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
        {text.stopped.resume}
      </Button>
      <RequestError failure={failure} />
    </form>
  );
}

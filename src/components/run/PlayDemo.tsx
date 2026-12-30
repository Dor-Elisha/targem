"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { RequestError } from "@/components/ui/RequestError";
import type { ButtonLook } from "@/components/ui/button-look";
import { useSend } from "@/components/ui/use-send";
import type { Episode } from "@/engine/episode";

type PlayDemoProps = ButtonLook & {
  /** The one episode the demo can play. */
  episode: Episode;
  children: string;
};

/** Starts the recorded run from the beginning. */
export function PlayDemo({ episode: { title, target }, children, ...look }: PlayDemoProps) {
  const router = useRouter();
  const { send, isPending, failure } = useSend<{ id: string }>(({ id }) => router.push(`/runs/${id}`));
  return (
    <div>
      <Button {...look} type="button" disabled={isPending} onClick={() => void send("/api/runs", { title, target })}>
        {children}
      </Button>
      <RequestError failure={failure} />
    </div>
  );
}

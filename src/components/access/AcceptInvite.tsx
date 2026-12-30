"use client";

import { useRouter } from "next/navigation";
import { useText } from "@/components/text/TextProvider";
import { Button } from "@/components/ui/Button";
import { RequestError } from "@/components/ui/RequestError";
import { useSend } from "@/components/ui/use-send";

/** Access starts with a click, so a chat app that previews the link does not use it. */
export function AcceptInvite({ token }: { token: string }) {
  const text = useText();
  const router = useRouter();
  const { send, isPending, failure } = useSend(() => {
    router.replace("/");
    router.refresh();
  });
  return (
    <div className="mt-6">
      <Button type="button" size="big" disabled={isPending} onClick={() => void send("/api/invite", { token })}>
        {text.invite.start}
      </Button>
      <RequestError failure={failure} />
    </div>
  );
}

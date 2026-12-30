"use client";

import { useRouter } from "next/navigation";
import { useText } from "@/components/text/TextProvider";
import { RequestError } from "@/components/ui/RequestError";
import { TextButton } from "@/components/ui/TextButton";
import { useSend } from "@/components/ui/use-send";

type GuestRow = { id: string; name: string; episodes: number; used: number };

export function GuestList({ guests }: { guests: GuestRow[] }) {
  const text = useText();
  const router = useRouter();
  const { send, isPending, failure } = useSend(() => router.refresh());
  if (guests.length === 0) return <p className="mt-3 text-muted">{text.admin.nobody}</p>;
  return (
    <>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {guests.map(({ id, name, episodes, used }) => (
          <li key={id} className="flex items-center gap-4 py-2">
            <span className="min-w-0 grow break-words">
              <bdi className="font-medium">{name}</bdi>
              <span className="block text-sm text-muted">
                {text.admin.used(used, episodes)}
              </span>
            </span>
            <span className="shrink-0 px-2">
              <TextButton
                look="bad"
                disabled={isPending}
                aria-label={text.admin.revokeName(name)}
                onClick={() => {
                  if (window.confirm(text.admin.confirmRevoke(name))) void send(`/api/admin/guests/${id}`, {}, "DELETE");
                }}
              >
                {text.admin.revoke}
              </TextButton>
            </span>
          </li>
        ))}
      </ul>
      <RequestError failure={failure} />
    </>
  );
}

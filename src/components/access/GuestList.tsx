"use client";

import { useRouter } from "next/navigation";
import { RequestError } from "@/components/ui/RequestError";
import { TextButton } from "@/components/ui/TextButton";
import { useSend } from "@/components/ui/use-send";
import { countEpisodes } from "@/lib/invites";

type GuestRow = { id: string; name: string; episodes: number; used: number };

export function GuestList({ guests }: { guests: GuestRow[] }) {
  const router = useRouter();
  const { send, isPending, failure } = useSend(() => router.refresh());
  if (guests.length === 0) return <p className="mt-3 text-muted">Nobody has access yet.</p>;
  return (
    <>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {guests.map(({ id, name, episodes, used }) => (
          <li key={id} className="flex items-center gap-4 py-2">
            <span className="min-w-0 grow break-words">
              <bdi className="font-medium">{name}</bdi>
              <span className="block text-sm text-muted">
                {used} of {countEpisodes(episodes)} used
              </span>
            </span>
            <span className="shrink-0 px-2">
              <TextButton
                look="bad"
                disabled={isPending}
                aria-label={`Revoke ${name}`}
                onClick={() => {
                  if (window.confirm(`Revoke access for ${name}? Their link stops working.`)) void send(`/api/admin/guests/${id}`, {}, "DELETE");
                }}
              >
                Revoke
              </TextButton>
            </span>
          </li>
        ))}
      </ul>
      <RequestError failure={failure} />
    </>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { RequestError } from "@/components/ui/RequestError";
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
            <button
              type="button"
              disabled={isPending}
              aria-label={`Revoke ${name}`}
              onClick={() => {
                if (window.confirm(`Revoke access for ${name}? Their link stops working.`)) void send(`/api/admin/guests/${id}`, {}, "DELETE");
              }}
              className="min-h-11 shrink-0 px-2 text-bad underline underline-offset-4"
            >
              Revoke
            </button>
          </li>
        ))}
      </ul>
      <RequestError failure={failure} />
    </>
  );
}

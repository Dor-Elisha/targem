"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CopyField } from "@/components/ui/CopyField";
import { RequestError } from "@/components/ui/RequestError";
import { TextField } from "@/components/ui/TextField";
import { useSend } from "@/components/ui/use-send";
import { DEFAULT_EPISODES, MAX_EPISODES } from "@/lib/invites";

/** Creates an invite. The link is shown once, because only its hash is stored. */
export function InviteForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [episodes, setEpisodes] = useState(String(DEFAULT_EPISODES));
  const [created, setCreated] = useState<{ name: string; url: string } | null>(null);
  const { send, isPending, failure } = useSend<{ url: string }>(({ url }) => {
    setCreated({ name, url });
    setName("");
    setEpisodes(String(DEFAULT_EPISODES));
    router.refresh();
  });
  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setCreated(null);
          void send("/api/admin/guests", { name, episodes: Number(episodes) });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <TextField label="Name" required maxLength={60} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
          <TextField
            label="Episodes"
            type="number"
            required
            min={1}
            max={MAX_EPISODES}
            value={episodes}
            onChange={(event) => setEpisodes(event.target.value)}
          />
        </div>
        <div className="mt-5">
          <Button type="submit" disabled={isPending}>
            Create link
          </Button>
        </div>
        <RequestError failure={failure} />
      </form>
      {created && (
        <section aria-label="New link" className="mt-6 rounded-[10px] bg-tint p-5">
          <CopyField label={`Link for ${created.name}`} value={created.url} />
          <p className="mt-3 text-sm text-muted">Copy it now. It is not shown again, and anyone who has it can use these episodes.</p>
        </section>
      )}
    </>
  );
}

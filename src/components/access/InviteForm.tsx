"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useText } from "@/components/text/TextProvider";
import { Button } from "@/components/ui/Button";
import { CopyField } from "@/components/ui/CopyField";
import { RequestError } from "@/components/ui/RequestError";
import { TextField } from "@/components/ui/TextField";
import { useSend } from "@/components/ui/use-send";
import { DEFAULT_EPISODES, MAX_EPISODES } from "@/lib/invites";

/** Creates an invite. The link is shown once, because only its hash is stored. */
export function InviteForm() {
  const text = useText();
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
          <TextField label={text.admin.name} required maxLength={60} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
          <TextField
            label={text.admin.episodes}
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
            {text.admin.createLink}
          </Button>
        </div>
        <RequestError failure={failure} />
      </form>
      {created && (
        <section aria-label={text.admin.newLink} className="mt-6 rounded-[10px] bg-tint p-5">
          <CopyField label={text.admin.linkFor(created.name)} value={created.url} />
          <p className="mt-3 text-sm text-muted">{text.admin.linkNote}</p>
        </section>
      )}
    </>
  );
}

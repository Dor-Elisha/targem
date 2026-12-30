import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { CopyField } from "@/components/ui/CopyField";
import type { EpisodeRef } from "@/engine/types";
import { OWNER_FIRST_NAME } from "@/lib/contact";
import { subtitlePath } from "@/lib/subtitles";

type SubtitleActionsProps = {
  episode: EpisodeRef;
  /** The address that guests may install. Missing when none is set up. */
  addon: { install: string; manifest: string } | null;
  /** What else to offer, under the actions. */
  children: ReactNode;
};

/** What can be done with a finished file: download it, or watch with it in Stremio. */
export function SubtitleActions({ episode, addon, children }: SubtitleActionsProps) {
  return (
    <section aria-label="Subtitles" className="mt-6 grid gap-3.5">
      <ButtonLink href={subtitlePath(episode)} download size="big">
        Download subtitles
      </ButtonLink>
      {addon && (
        <ButtonLink href={addon.install} look="quiet" size="big">
          Add to Stremio
        </ButtonLink>
      )}
      {children}
      {addon && (
        <div className="mt-2 text-muted">
          <p>
            They are also in {OWNER_FIRST_NAME}&apos;s Stremio addon. Add it once, and every translated episode shows up there automatically.
          </p>
          <details className="mt-1">
            <summary className="min-h-11 content-center text-accent">Did Stremio not open?</summary>
            <p className="mb-3">Copy this address and paste it in the search box of the Addons page in Stremio.</p>
            <CopyField label="Addon address" value={addon.manifest} />
          </details>
        </div>
      )}
    </section>
  );
}

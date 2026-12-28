import type { EpisodeRef } from "@/engine/types";
import { OWNER_FIRST_NAME } from "@/lib/contact";
import { subtitlePath } from "@/lib/subtitles";
import { ButtonLink } from "./ButtonLink";
import { CopyField } from "./CopyField";

type SubtitleActionsProps = {
  episode: EpisodeRef;
  /** The address that guests may install. Missing when none is set up. */
  addon: { install: string; manifest: string } | null;
};

/** What can be done with a finished file: download it, or watch with it in Stremio. */
export function SubtitleActions({ episode, addon }: SubtitleActionsProps) {
  return (
    <section aria-label="Subtitles" className="mt-6 rounded-md border border-line bg-surface p-4 sm:p-5">
      <p className="font-medium">Your subtitles are ready.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <ButtonLink href={subtitlePath(episode)} download>
          Download subtitles
        </ButtonLink>
        {addon && (
          <ButtonLink href={addon.install} look="quiet">
            Add to Stremio
          </ButtonLink>
        )}
      </div>
      {addon && (
        <>
          <p className="mt-4 text-muted">
            They are also in {OWNER_FIRST_NAME}&apos;s Stremio addon. Add it once, and every translated episode shows up there automatically.
          </p>
          <details className="mt-3">
            <summary className="min-h-11 content-center text-sm text-muted">Did Stremio not open?</summary>
            <p className="mb-3 text-sm text-muted">Copy this address and paste it in the search box of the Addons page in Stremio.</p>
            <CopyField label="Addon address" value={addon.manifest} />
          </details>
        </>
      )}
    </section>
  );
}

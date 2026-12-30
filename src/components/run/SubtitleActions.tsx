import type { ReactNode } from "react";
import { useText } from "@/components/text/TextProvider";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { CopyField } from "@/components/ui/CopyField";
import { DownloadLink } from "@/components/ui/DownloadLink";
import type { VideoRef } from "@/engine/types";
import { OWNER_FIRST_NAME } from "@/lib/contact";

type SubtitleActionsProps = {
  target: VideoRef;
  /** The address that guests may install. Missing when none is set up. */
  addon: { install: string; manifest: string } | null;
  /** What else to offer, under the actions. */
  children: ReactNode;
};

/** What can be done with a finished file: download it, or watch with it in Stremio. */
export function SubtitleActions({ target, addon, children }: SubtitleActionsProps) {
  const { ready } = useText();
  return (
    <section aria-label={ready.subtitles} className="mt-6 grid gap-3.5">
      <DownloadLink target={target} />
      {addon && (
        <ButtonLink href={addon.install} look="quiet" size="big">
          {ready.addToStremio}
        </ButtonLink>
      )}
      {children}
      {addon && (
        <div className="mt-2 text-muted">
          <p>{ready.addonNote(OWNER_FIRST_NAME)}</p>
          <details className="mt-1">
            <summary className="min-h-11 content-center text-accent">{ready.addonHelp}</summary>
            <p className="mb-3">{ready.addonHelpText}</p>
            <CopyField label={ready.addonAddress} value={addon.manifest} />
          </details>
        </div>
      )}
    </section>
  );
}

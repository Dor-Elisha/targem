"use client";

import { useState } from "react";
import { useText } from "@/components/text/TextProvider";
import type { VideoRef } from "@/engine/types";
import type { Failure } from "@/lib/failure";
import { subtitlePath } from "@/lib/subtitles";
import { ButtonLink } from "./ButtonLink";
import { RequestError } from "./RequestError";

const isAvailable = (path: string) =>
  fetch(path, { method: "HEAD", cache: "no-store" }).then(({ ok }) => ok, () => false);

/** Downloads a finished file. It asks for the file first, because a phone saves an error answer as if it were the file. */
export function DownloadLink({ target }: { target: VideoRef }) {
  const text = useText();
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const path = subtitlePath(target);

  async function download() {
    setIsPending(true);
    setFailure(null);
    if (await isAvailable(path)) window.location.assign(path);
    else setFailure({ error: text.downloadFailed, code: "download_failed", activeId: null });
    setIsPending(false);
  }

  return (
    <div>
      <ButtonLink
        href={path}
        size="big"
        aria-disabled={isPending}
        onClick={(event) => {
          event.preventDefault();
          if (!isPending) void download();
        }}
      >
        {text.downloadSubtitles}
      </ButtonLink>
      <RequestError failure={failure} />
    </div>
  );
}

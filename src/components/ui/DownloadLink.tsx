"use client";

import { useState } from "react";
import type { VideoRef } from "@/engine/types";
import type { Failure } from "@/lib/send-json";
import { subtitlePath } from "@/lib/subtitles";
import { ButtonLink } from "./ButtonLink";
import { RequestError } from "./RequestError";

const FAILED: Failure = { error: "The subtitles could not be downloaded. Try again in a minute", activeId: null };

const isAvailable = (path: string) =>
  fetch(path, { method: "HEAD", cache: "no-store" }).then(({ ok }) => ok, () => false);

/** Downloads a finished file. It asks for the file first, because a phone saves an error answer as if it were the file. */
export function DownloadLink({ target }: { target: VideoRef }) {
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const path = subtitlePath(target);

  async function download() {
    setIsPending(true);
    setFailure(null);
    if (await isAvailable(path)) window.location.assign(path);
    else setFailure(FAILED);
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
        Download subtitles
      </ButtonLink>
      <RequestError failure={failure} />
    </div>
  );
}

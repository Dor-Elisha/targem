"use client";

import { useState } from "react";
import { postRun, type PostResult } from "@/lib/post-run";

/** Sends one request at a time and keeps the reason when it fails. */
export function usePostRun(onSuccess: (id: string) => void) {
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<Extract<PostResult, { ok: false }> | null>(null);

  async function send(path: string, body: unknown) {
    setIsPending(true);
    setFailure(null);
    const result = await postRun(path, body);
    if (result.ok) onSuccess(result.id);
    else setFailure(result);
    setIsPending(false);
  }
  return { send, isPending, failure };
}

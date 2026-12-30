"use client";

import { useState } from "react";
import type { Failure } from "@/lib/failure";
import { sendJson } from "@/lib/send-json";

/** Sends one request at a time and keeps the reason when it fails. */
export function useSend<T>(onSuccess: (value: T) => void) {
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  async function send(path: string, body: unknown = {}, method: "POST" | "DELETE" = "POST") {
    setIsPending(true);
    setFailure(null);
    const result = await sendJson<T>(method, path, body);
    if (result.ok) onSuccess(result.value);
    else setFailure(result);
    setIsPending(false);
  }
  return { send, isPending, failure };
}

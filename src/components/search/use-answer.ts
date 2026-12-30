"use client";

import { useEffect, useState } from "react";
import { getJson } from "@/lib/get-json";

type Answer<T> = { answer: T | null; hasFailed: boolean; retry: () => void };

/** Loads what the server knows about the chosen series or movie. */
export function useAnswer<T>(address: string): Answer<T> {
  const [answer, setAnswer] = useState<T | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getJson<T>(address, signal).then(
      (loaded) => !signal.aborted && setAnswer(loaded),
      () => !signal.aborted && setHasFailed(true),
    );
    return () => controller.abort();
  }, [address, attempt]);

  function retry() {
    setHasFailed(false);
    setAttempt((count) => count + 1);
  }
  return { answer, hasFailed, retry };
}

"use client";

import { useEffect, useState } from "react";
import { getJson } from "@/lib/get-json";
import type { SeasonsAnswer } from "@/lib/series";

type Seasons = { answer: SeasonsAnswer | null; hasFailed: boolean; retry: () => void };

/** Loads the seasons of one series. */
export function useSeasons(imdb: string): Seasons {
  const [answer, setAnswer] = useState<SeasonsAnswer | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getJson<SeasonsAnswer>(`/api/series/${imdb}`, signal).then(
      (loaded) => !signal.aborted && setAnswer(loaded),
      () => !signal.aborted && setHasFailed(true),
    );
    return () => controller.abort();
  }, [imdb, attempt]);

  function retry() {
    setHasFailed(false);
    setAttempt((count) => count + 1);
  }
  return { answer, hasFailed, retry };
}

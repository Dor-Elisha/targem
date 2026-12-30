"use client";

import { useEffect, useState } from "react";
import { useText } from "@/components/text/TextProvider";
import { getJson } from "@/lib/get-json";
import type { Suggestion } from "@/lib/movies";
import { MIN_QUERY_LENGTH } from "@/lib/series";

const TYPING_PAUSE_MS = 200;

type Result = { query: string; items: Suggestion[]; hasFailed: boolean };
type Suggestions = { items: Suggestion[]; message: string | null };

/** Searches after a short pause in typing. Earlier suggestions stay until new ones arrive. */
export function useSuggestions(text: string, nothingFound: string): Suggestions {
  const { search } = useText();
  const query = text.trim();
  const isLongEnough = query.length >= MIN_QUERY_LENGTH;
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!isLongEnough) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const items = await getJson<Suggestion[]>(`/api/series?q=${encodeURIComponent(query)}`, signal);
        if (!signal.aborted) setResult({ query, items, hasFailed: false });
      } catch {
        if (!signal.aborted) setResult({ query, items: [], hasFailed: true });
      }
    }, TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, isLongEnough]);

  if (!isLongEnough) return { items: [], message: null };
  const items = result?.items ?? [];
  if (items.length > 0) return { items, message: null };
  if (result?.query !== query) return { items, message: search.searching };
  return { items, message: result.hasFailed ? search.failed : nothingFound };
}

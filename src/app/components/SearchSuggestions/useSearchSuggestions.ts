"use client";

import { useEffect, useRef, useState } from "react";
import {
  normalizeSuggestQuery,
  SUGGEST_MIN_LENGTH,
  type SearchSuggestion,
} from "../../lib/suggestQuery";

const DEBOUNCE_MS = 250;
const MAX_SUGGESTIONS = 5;
const MEMO_LIMIT = 200;
const EMPTY: SearchSuggestion[] = [];

// Session-level memo of completed, cacheable responses (keyed by normalized query).
const memo = new Map<string, SearchSuggestion[]>();

function remember(key: string, suggestions: SearchSuggestion[]) {
  memo.set(key, suggestions);
  if (memo.size > MEMO_LIMIT) memo.delete(memo.keys().next().value as string);
}

/** Test hook: the memo outlives component instances by design. */
export function clearSuggestionMemo() {
  memo.clear();
}

function parseSuggestions(data: unknown): SearchSuggestion[] {
  const list = (data as { suggestions?: unknown } | null)?.suggestions;
  if (!Array.isArray(list)) return EMPTY;
  return list
    .filter(
      (item): item is SearchSuggestion =>
        !!item &&
        (item.type === "article" || item.type === "topic") &&
        typeof item.label === "string" &&
        typeof item.href === "string" &&
        item.href.startsWith("/")
    )
    .slice(0, MAX_SUGGESTIONS);
}

export function useSearchSuggestions(rawQuery: string, enabled: boolean) {
  const query = normalizeSuggestQuery(rawQuery);
  const active = enabled && query.length >= SUGGEST_MIN_LENGTH;

  // Last completed result. Kept while the next query loads to avoid flicker.
  const [result, setResult] = useState<{ key: string; suggestions: SearchSuggestion[] } | null>(null);
  const latestKey = useRef("");
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    latestKey.current = active ? query : "";
    if (!active) {
      controllerRef.current?.abort();
      controllerRef.current = null;
      setResult(null);
      return;
    }

    const cached = memo.get(query);
    if (cached) {
      setResult({ key: query, suggestions: cached });
      return;
    }

    const timer = setTimeout(() => {
      // An in-flight request for this key may have completed during the debounce.
      const completed = memo.get(query);
      if (completed) {
        setResult({ key: query, suggestions: completed });
        return;
      }
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      fetch(`/api/search-suggest?${new URLSearchParams({ q: query })}`, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) throw new Error(`Suggestions failed: ${response.status}`);
          const suggestions = parseSuggestions(await response.json());
          // Degraded server responses are no-store; don't pin them for the session.
          const noStore = response.headers?.get("Cache-Control")?.includes("no-store");
          if (!noStore) remember(query, suggestions);
          if (latestKey.current === query) setResult({ key: query, suggestions });
        })
        .catch((error: unknown) => {
          // Aborted means a newer request superseded this one: still loading, not empty.
          if ((error as { name?: string })?.name === "AbortError") return;
          if (latestKey.current === query) setResult({ key: query, suggestions: EMPTY });
        });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, active]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return {
    suggestions: active && result ? result.suggestions : EMPTY,
    isLoading: active && result?.key !== query,
    query,
  };
}

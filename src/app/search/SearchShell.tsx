"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useState,
  useTransition,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import SearchResultsSkeleton from "./SearchResultsSkeleton";
import { useSearchSuggestions } from "./useSearchSuggestions";
import { SUGGEST_MIN_LENGTH, type SearchSuggestion } from "../lib/suggestQuery";

const TYPE_LABEL: Record<SearchSuggestion["type"], string> = {
  article: "Article",
  topic: "Topic",
};

function highlightMatch(label: string, query: string): ReactNode {
  const lower = label.toLowerCase();
  // Some characters change length when lowercased; indexes would no longer line up.
  if (!query || lower.length !== label.length) return label;
  const index = lower.replace(/’/g, "'").indexOf(query);
  if (index < 0) return label;
  return (
    <>
      {label.slice(0, index)}
      <strong>{label.slice(index, index + query.length)}</strong>
      {label.slice(index + query.length)}
    </>
  );
}

export default function SearchShell({
  query,
  children,
}: {
  query: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [value, setValue] = useState(query);
  // Only typing opens suggestions; navigation-driven value changes must not.
  const [userTyped, setUserTyped] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  const {
    suggestions,
    isLoading,
    query: suggestQuery,
  } = useSearchSuggestions(value, userTyped);

  useEffect(() => {
    setValue(query);
    setUserTyped(false);
  }, [query]);

  // Reset during render (not in an effect) so a stale index never lands on new rows.
  const [shownSuggestions, setShownSuggestions] = useState(suggestions);
  if (shownSuggestions !== suggestions) {
    setShownSuggestions(suggestions);
    setActiveIndex(-1);
  }

  const isOpen = userTyped && suggestQuery.length >= SUGGEST_MIN_LENGTH;
  const isExpanded = isOpen && suggestions.length > 0;
  const showEmpty = isOpen && !isLoading && suggestions.length === 0;
  const optionId = (index: number) => `${listId}-option-${index}`;

  const close = () => {
    setUserTyped(false);
    setActiveIndex(-1);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    close();
    const next = value.trim().slice(0, 280);
    if (!next) return;
    startTransition(() => {
      router.push(`/search?${new URLSearchParams({ q: next })}`);
    });
  };

  const select = (suggestion: SearchSuggestion) => {
    close();
    if (suggestion.type === "topic") {
      setValue(suggestion.label);
      startTransition(() => {
        router.push(suggestion.href);
      });
    } else {
      // No transition: the "Searching for…" skeleton would show the typed text.
      router.push(suggestion.href);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // keyCode 229: Safari reports IME confirmation keys after composition ends.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const count = suggestions.length;
    switch (event.key) {
      case "ArrowDown":
        if (!isExpanded) return;
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % count);
        break;
      case "ArrowUp":
        if (!isExpanded) return;
        event.preventDefault();
        setActiveIndex((index) => (index <= 0 ? count - 1 : index - 1));
        break;
      case "Enter":
        if (isExpanded && activeIndex >= 0 && activeIndex < count) {
          event.preventDefault();
          select(suggestions[activeIndex]);
        }
        break;
      case "Escape":
        if (!isOpen) return;
        // type="search" clears the input on Esc in Chrome/Safari.
        event.preventDefault();
        close();
        break;
    }
  };

  const status = !isOpen
    ? ""
    : isExpanded
      ? `${suggestions.length} suggestion${suggestions.length === 1 ? "" : "s"}`
      : showEmpty
        ? "No suggestions"
        : "";

  return (
    <>
      <div className="content-search-combobox">
        <form className="content-search-form" role="search" onSubmit={onSubmit}>
          <input
            type="search"
            name="q"
            aria-label="Search articles"
            placeholder="Search articles…"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setUserTyped(true);
              setActiveIndex(-1);
            }}
            onKeyDown={onKeyDown}
            onBlur={close}
            maxLength={280}
            required
            autoComplete="off"
            role="combobox"
            aria-expanded={isExpanded}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              isExpanded && activeIndex >= 0 ? optionId(activeIndex) : undefined
            }
          />
          <button
            type="submit"
            className="content-search-submit"
            aria-label="Search"
            disabled={isPending}
          >
            <Search size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </form>
        <div
          className="content-search-suggestions"
          hidden={!isOpen}
          data-loading={isLoading || undefined}
          // Keeps focus in the input for row clicks and scrollbar drags alike.
          onMouseDown={(event) => event.preventDefault()}
        >
          <ul id={listId} role="listbox" aria-label="Search suggestions" hidden={!isExpanded}>
            {isExpanded &&
              suggestions.map((suggestion, index) => (
                <li
                  key={`${suggestion.type}:${suggestion.href}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className="content-search-suggestion"
                  onClick={() => select(suggestion)}
                  onMouseMove={() => {
                    if (index !== activeIndex) setActiveIndex(index);
                  }}
                >
                  <span className="content-search-suggestion-label">
                    {highlightMatch(suggestion.label, suggestQuery)}
                  </span>
                  <span className="content-search-suggestion-type">
                    {TYPE_LABEL[suggestion.type]}
                  </span>
                </li>
              ))}
          </ul>
          {isOpen && isLoading && !isExpanded && (
            <p className="content-search-suggestions-note">Loading suggestions…</p>
          )}
          {showEmpty && (
            <p className="content-search-suggestions-note">No suggestions</p>
          )}
        </div>
        <span className="content-search-status" aria-live="polite">
          {status}
        </span>
      </div>
      {isPending ? (
        <SearchResultsSkeleton query={value.trim()} />
      ) : (
        children
      )}
    </>
  );
}

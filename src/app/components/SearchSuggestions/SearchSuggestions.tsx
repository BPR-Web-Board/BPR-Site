"use client";

import type { ReactNode } from "react";
import type { SearchSuggestion } from "../../lib/suggestQuery";
import type { SearchComboboxPopup } from "./useSearchCombobox";
import "./SearchSuggestions.css";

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

/** The suggestion popup and its live status, driven by useSearchCombobox. */
export default function SearchSuggestions({
  popup,
  className = "",
}: {
  popup: SearchComboboxPopup;
  className?: string;
}) {
  const {
    listId,
    optionId,
    suggestions,
    query,
    isOpen,
    isExpanded,
    isLoading,
    showEmpty,
    activeIndex,
    setActiveIndex,
    select,
    status,
  } = popup;

  return (
    <>
      <div
        className={`search-suggestions ${className}`.trim()}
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
                className="search-suggestion"
                onClick={() => select(suggestion)}
                onMouseMove={() => {
                  if (index !== activeIndex) setActiveIndex(index);
                }}
              >
                <span className="search-suggestion-label">
                  {highlightMatch(suggestion.label, query)}
                </span>
                <span className="search-suggestion-type">
                  {TYPE_LABEL[suggestion.type]}
                </span>
              </li>
            ))}
        </ul>
        {isOpen && isLoading && !isExpanded && (
          <p className="search-suggestions-note">Loading suggestions…</p>
        )}
        {showEmpty && <p className="search-suggestions-note">No suggestions</p>}
      </div>
      <span className="search-suggestions-status" aria-live="polite">
        {status}
      </span>
    </>
  );
}

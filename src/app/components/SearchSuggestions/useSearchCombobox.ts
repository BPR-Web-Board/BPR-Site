"use client";

import {
  useId,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { useSearchSuggestions } from "./useSearchSuggestions";
import { SUGGEST_MIN_LENGTH, type SearchSuggestion } from "../../lib/suggestQuery";

/**
 * Shared autocomplete state for a search input: the typed text, the suggestion
 * list, the highlighted row and keyboard handling (ARIA 1.2 combobox pattern).
 * Callers decide what selecting a suggestion does via `onSelect`.
 */
export function useSearchCombobox({
  initialValue = "",
  onSelect,
}: {
  initialValue?: string;
  onSelect: (suggestion: SearchSuggestion) => void;
}) {
  const [value, setValue] = useState(initialValue);
  // Only typing opens suggestions; navigation-driven value changes must not.
  const [userTyped, setUserTyped] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  const { suggestions, isLoading, query } = useSearchSuggestions(value, userTyped);

  // Reset during render (not in an effect) so a stale index never lands on new rows.
  const [shownSuggestions, setShownSuggestions] = useState(suggestions);
  if (shownSuggestions !== suggestions) {
    setShownSuggestions(suggestions);
    setActiveIndex(-1);
  }

  const isOpen = userTyped && query.length >= SUGGEST_MIN_LENGTH;
  const isExpanded = isOpen && suggestions.length > 0;
  const showEmpty = isOpen && !isLoading && suggestions.length === 0;
  const optionId = (index: number) => `${listId}-option-${index}`;

  const close = () => {
    setUserTyped(false);
    setActiveIndex(-1);
  };

  const select = (suggestion: SearchSuggestion) => {
    close();
    onSelect(suggestion);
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
        // type="search" clears the input on Esc in Chrome/Safari. Stop propagation
        // so a surrounding Esc handler (e.g. the navbar) only runs on a second press.
        event.preventDefault();
        event.stopPropagation();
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

  return {
    value,
    setValue,
    close,
    inputProps: {
      value,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        setValue(event.target.value);
        setUserTyped(true);
        setActiveIndex(-1);
      },
      onKeyDown,
      onBlur: close,
      autoComplete: "off",
      role: "combobox",
      "aria-expanded": isExpanded,
      "aria-controls": listId,
      "aria-autocomplete": "list" as const,
      "aria-activedescendant":
        isExpanded && activeIndex >= 0 ? optionId(activeIndex) : undefined,
    },
    popup: {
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
    },
  };
}

export type SearchComboboxPopup = ReturnType<typeof useSearchCombobox>["popup"];

"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import SearchResultsSkeleton from "./SearchResultsSkeleton";
import SearchSuggestions from "../components/SearchSuggestions/SearchSuggestions";
import { useSearchCombobox } from "../components/SearchSuggestions/useSearchCombobox";

export default function SearchShell({
  query,
  children,
}: {
  query: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const combobox = useSearchCombobox({
    initialValue: query,
    onSelect: (suggestion) => {
      if (suggestion.type === "topic") {
        combobox.setValue(suggestion.label);
        startTransition(() => {
          router.push(suggestion.href);
        });
      } else {
        // No transition: the "Searching for…" skeleton would show the typed text.
        router.push(suggestion.href);
      }
    },
  });
  const { value, setValue, close } = combobox;

  useEffect(() => {
    setValue(query);
    close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    close();
    const next = value.trim().slice(0, 280);
    if (!next) return;
    startTransition(() => {
      router.push(`/search?${new URLSearchParams({ q: next })}`);
    });
  };

  return (
    <>
      <div className="content-search-combobox">
        <form className="content-search-form" role="search" onSubmit={onSubmit}>
          <input
            type="search"
            name="q"
            aria-label="Search articles"
            placeholder="Search articles…"
            maxLength={280}
            required
            {...combobox.inputProps}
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
        <SearchSuggestions popup={combobox.popup} />
      </div>
      {isPending ? (
        <SearchResultsSkeleton query={value.trim()} />
      ) : (
        children
      )}
    </>
  );
}

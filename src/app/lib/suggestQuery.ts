// Shared by the browser (useSearchSuggestions) and the server (search-suggest route),
// so keep this module free of server-only imports.

export const SUGGEST_MIN_LENGTH = 2;
export const SUGGEST_MAX_LENGTH = 100;

export type SearchSuggestion = {
  type: "article" | "topic";
  label: string;
  href: string;
};

export function normalizeSuggestQuery(q: string): string {
  return q
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/’/g, "'")
    .slice(0, SUGGEST_MAX_LENGTH)
    // Trim again so a cut on a space stays stable when normalized twice.
    .trimEnd();
}

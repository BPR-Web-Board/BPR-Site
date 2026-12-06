// Description: Search autocomplete suggestions (articles + topics) from WordPress.
// Uses its own axios client with a short timeout, and no withCache: caching
// arbitrary keystrokes would evict hot entries from the shared cache. The route
// relies on the CDN for caching instead.

import axios from "axios";
import { decode } from "he";
import { api, getAllCategories } from "./wordpress";
import { getArticleLink, stripHtml } from "./utils";
import {
  normalizeSuggestQuery,
  type SearchSuggestion,
} from "./suggestQuery";
import type { Category } from "./types";

export { normalizeSuggestQuery, type SearchSuggestion } from "./suggestQuery";

const SUGGEST_LIMIT = 5;
const CATEGORIES_TIMEOUT_MS = 3000;

// The stale @types/axios in devDependencies mistypes defaults.headers.
const sharedHeaders = api.defaults.headers as unknown as Record<string, string>;

export const suggestApi = axios.create({
  baseURL: api.defaults.baseURL,
  timeout: 3000,
  headers: {
    Accept: sharedHeaders.Accept,
    "User-Agent": sharedHeaders["User-Agent"],
  },
});

type SuggestPost = {
  id: number;
  slug: string;
  title?: { rendered?: string };
  categories?: number[];
};

type SuggestTag = { id: number; name: string };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function comparable(text: string): string {
  return text.toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();
}

const LEADING_PUNCTUATION = /^["'“”‘(\[{«¿¡—–-]+/;

/** 0: label starts with query, 1: a word starts with query, 2: anything else. */
function rankOf(label: string, query: string): number {
  const text = comparable(label);
  if (text.startsWith(query)) return 0;
  let start = 0;
  while (start < text.length) {
    if (text.slice(start).replace(LEADING_PUNCTUATION, "").startsWith(query)) {
      return 1;
    }
    const nextSpace = text.indexOf(" ", start);
    if (nextSpace === -1) break;
    start = nextSpace + 1;
  }
  return 2;
}

function toArticle(post: SuggestPost, categories: Category[]): SearchSuggestion | null {
  const label = stripHtml(post.title?.rendered || "").trim();
  if (!label || !post.slug) return null;
  const ids = post.categories || [];
  const categories_obj = categories.filter((cat) => ids.includes(cat.id));
  const href = getArticleLink({ id: post.id, slug: post.slug, categories_obj });
  if (href === "#") return null;
  return { type: "article", label, href };
}

function toTopic(tag: SuggestTag): SearchSuggestion | null {
  const label = decode(tag.name || "").trim();
  if (!label) return null;
  return { type: "topic", label, href: `/search?${new URLSearchParams({ q: label })}` };
}

export async function getSearchSuggestions(
  q: string
): Promise<{ suggestions: SearchSuggestion[]; degraded: boolean }> {
  const query = normalizeSuggestQuery(q);

  const [posts, tags, categories] = await Promise.allSettled([
    suggestApi.get<SuggestPost[]>("/wp-json/wp/v2/posts", {
      params: {
        search: query,
        orderby: "relevance",
        _fields: "id,slug,title,categories",
        per_page: SUGGEST_LIMIT,
      },
    }),
    suggestApi.get<SuggestTag[]>("/wp-json/wp/v2/tags", {
      params: {
        search: query,
        hide_empty: true,
        orderby: "count",
        order: "desc",
        per_page: 3,
      },
    }),
    withTimeout(getAllCategories(), CATEGORIES_TIMEOUT_MS),
  ]);

  const categoryList =
    categories.status === "fulfilled" ? categories.value : [];
  // Without categories, article links would fall back to /world/...; drop them.
  const canLinkArticles = categoryList.length > 0;
  const degraded =
    !canLinkArticles ||
    posts.status === "rejected" ||
    tags.status === "rejected";

  const articles =
    canLinkArticles && posts.status === "fulfilled" && Array.isArray(posts.value.data)
      ? posts.value.data
          .map((post) => toArticle(post, categoryList))
          .filter((item): item is SearchSuggestion => item !== null)
      : [];
  const topics =
    tags.status === "fulfilled" && Array.isArray(tags.value.data)
      ? tags.value.data
          .map(toTopic)
          .filter((item): item is SearchSuggestion => item !== null)
      : [];

  // Articles come first so dedupe keeps the article over a same-named topic.
  const seen = new Set<string>();
  const unique = [...articles, ...topics].filter((item) => {
    const key = comparable(item.label);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Array.prototype.sort is stable, so ties keep WordPress's order.
  const suggestions = unique
    .map((item) => ({ item, rank: rankOf(item.label, query) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item)
    .slice(0, SUGGEST_LIMIT);

  return { suggestions, degraded };
}

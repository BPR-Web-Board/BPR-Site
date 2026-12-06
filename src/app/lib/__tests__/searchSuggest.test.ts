import AxiosMockAdapter from "axios-mock-adapter";
import { getSearchSuggestions, normalizeSuggestQuery, suggestApi } from "../searchSuggest";
import { api, getAllCategories } from "../wordpress";

jest.mock("../wordpress", () => {
  const actual = jest.requireActual("../wordpress");
  return { ...actual, getAllCategories: jest.fn() };
});

const CATEGORIES = [
  { id: 1, slug: "usa", name: "USA" },
  { id: 2, slug: "culture", name: "Culture" },
];

const post = (id: number, title: string, categories = [1]) => ({
  id,
  slug: `post-${id}`,
  title: { rendered: title },
  categories,
});

let suggest: AxiosMockAdapter;
let shared: AxiosMockAdapter;

beforeEach(() => {
  suggest = new AxiosMockAdapter(suggestApi);
  shared = new AxiosMockAdapter(api);
  jest.mocked(getAllCategories).mockResolvedValue(CATEGORIES as never);
});

afterEach(() => {
  suggest.restore();
  shared.restore();
  jest.useRealTimers();
});

test("normalizeSuggestQuery trims, lowercases, collapses spaces, maps curly apostrophes, and caps length", () => {
  expect(normalizeSuggestQuery("  Biden’s   PLAN \n")).toBe("biden's plan");
  expect(normalizeSuggestQuery("x".repeat(250))).toHaveLength(100);
  expect(normalizeSuggestQuery("   ")).toBe("");
  const cutOnSpace = normalizeSuggestQuery(`${"a".repeat(99)} b`);
  expect(cutOnSpace).toBe("a".repeat(99));
  expect(normalizeSuggestQuery(cutOnSpace)).toBe(cutOnSpace);
});

test("short or blank queries never reach WordPress", async () => {
  expect(await getSearchSuggestions("  a ")).toEqual({ suggestions: [], degraded: false });
  expect(suggest.history.get).toHaveLength(0);
});

test("malformed items are skipped and a non-array body marks the result degraded", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [
    null,
    { id: 7, slug: "x", title: { rendered: 42 }, categories: [1] },
    { id: 8, slug: "ok", title: { rendered: "Election night" }, categories: 1 },
  ]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, "<html>maintenance</html>");
  const { suggestions, degraded } = await getSearchSuggestions("ele");
  expect(suggestions).toEqual([{ type: "article", label: "Election night", href: "/world/article/ok" }]);
  expect(degraded).toBe(true);
});

test("ranks label-prefix matches above word-prefix matches above other matches, keeping WordPress order on ties", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [
    post(1, "A history of reclimate thinking"),
    post(2, "The “Climate” debate"),
    post(3, "Climate policy now"),
    post(4, "Why (climate) matters"),
  ]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [{ id: 9, name: "Climate Change" }]);

  const { suggestions, degraded } = await getSearchSuggestions("Climate");
  expect(degraded).toBe(false);
  expect(suggestions.map((s) => s.label)).toEqual([
    "Climate policy now",
    "Climate Change",
    "The “Climate” debate",
    "Why (climate) matters",
    "A history of reclimate thinking",
  ]);
  expect(suggestions[0]).toEqual({
    type: "article",
    label: "Climate policy now",
    href: "/united-states/article/post-3",
  });
  expect(suggestions[1]).toEqual({
    type: "topic",
    label: "Climate Change",
    href: "/search?q=Climate+Change",
  });
});

test("multi-word queries match at a word boundary", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [
    post(1, "Notes on change"),
    post(2, "Fighting climate change"),
  ]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, []);
  const { suggestions } = await getSearchSuggestions("climate ch");
  expect(suggestions.map((s) => s.label)).toEqual(["Fighting climate change", "Notes on change"]);
});

test("dedupes labels case-insensitively and keeps the article", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [post(1, "Gun Control")]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [{ id: 5, name: "gun control" }]);
  const { suggestions } = await getSearchSuggestions("gun");
  expect(suggestions).toEqual([
    { type: "article", label: "Gun Control", href: "/united-states/article/post-1" },
  ]);
});

test("caps the list at 5", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [1, 2, 3, 4, 5].map((id) => post(id, `Policy ${id}`)));
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [
    { id: 1, name: "Policy A" },
    { id: 2, name: "Policy B" },
    { id: 3, name: "Policy C" },
  ]);
  const { suggestions } = await getSearchSuggestions("policy");
  expect(suggestions).toHaveLength(5);
});

test("a failed posts request still returns topics, marked degraded", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(500);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [{ id: 1, name: "Elections" }]);
  const { suggestions, degraded } = await getSearchSuggestions("ele");
  expect(suggestions.map((s) => s.type)).toEqual(["topic"]);
  expect(degraded).toBe(true);
});

test("empty categories drop articles, keep topics, and mark the result degraded", async () => {
  jest.mocked(getAllCategories).mockResolvedValue([]);
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [post(1, "Elections 2026")]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [{ id: 1, name: "Elections" }]);
  const result = await getSearchSuggestions("ele");
  expect(result).toEqual({
    suggestions: [{ type: "topic", label: "Elections", href: "/search?q=Elections" }],
    degraded: true,
  });
});

test("a hanging categories call times out after 3s instead of blocking", async () => {
  jest.useFakeTimers();
  jest.mocked(getAllCategories).mockReturnValue(new Promise(() => {}));
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [post(1, "Elections 2026")]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [{ id: 1, name: "Elections" }]);
  const pending = getSearchSuggestions("ele");
  await jest.advanceTimersByTimeAsync(3000);
  const result = await pending;
  expect(result.degraded).toBe(true);
  expect(result.suggestions.map((s) => s.type)).toEqual(["topic"]);
});

test("decodes HTML entities and matches curly apostrophes against straight ones", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [
    post(1, "Inside <em>Biden&#8217;s</em> plan &amp; more"),
  ]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [{ id: 1, name: "Biden&#8217;s Agenda" }]);
  const { suggestions } = await getSearchSuggestions("biden's");
  expect(suggestions.map((s) => s.label)).toEqual([
    "Biden’s Agenda",
    "Inside Biden’s plan & more",
  ]);
});

test("sends the expected WordPress params", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, []);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, []);
  await getSearchSuggestions("  Trade  War ");
  const [posts] = suggest.history.get.filter((r) => r.url === "/wp-json/wp/v2/posts");
  const [tags] = suggest.history.get.filter((r) => r.url === "/wp-json/wp/v2/tags");
  expect(posts.params).toEqual({ search: "trade war", orderby: "relevance", _fields: "id,slug,title,categories", per_page: 5 });
  expect(tags.params).toEqual({ search: "trade war", hide_empty: true, orderby: "count", order: "desc", per_page: 3 });
  expect(suggestApi.defaults.timeout).toBe(3000);
  expect(suggestApi.defaults.baseURL).toBe(api.defaults.baseURL);
  const headers = suggestApi.defaults.headers as unknown as Record<string, string>;
  expect(headers.Accept).toBe("application/json");
  expect(headers["User-Agent"]).toMatch(/^BPR-Site\//);
});

test("suggestion requests never go through the shared api client", async () => {
  suggest.onGet("/wp-json/wp/v2/posts").reply(200, [post(1, "Elections")]);
  suggest.onGet("/wp-json/wp/v2/tags").reply(200, [{ id: 1, name: "Elections" }]);
  await getSearchSuggestions("ele");
  expect(shared.history.get).toHaveLength(0);
  expect(suggest.history.get).toHaveLength(2);
});

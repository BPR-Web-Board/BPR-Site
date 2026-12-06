import { NextRequest } from "next/server";
import { GET } from "../route";
import { getSearchSuggestions } from "@/app/lib/searchSuggest";

jest.mock("@/app/lib/searchSuggest", () => ({ getSearchSuggestions: jest.fn() }));

const request = (q?: string) =>
  new NextRequest(
    `http://localhost/api/search-suggest${q === undefined ? "" : `?${new URLSearchParams({ q })}`}`
  );

const SUGGESTIONS = [{ type: "topic", label: "Elections", href: "/search?q=Elections" }];

beforeEach(() => {
  jest.resetAllMocks();
});

test.each([undefined, "", "a", "   b   "])("query %p under 2 characters makes no WordPress call", async (q) => {
  const response = await GET(request(q));
  expect(await response.json()).toEqual({ suggestions: [] });
  expect(response.headers.has("Vercel-CDN-Cache-Control")).toBe(false);
  expect(getSearchSuggestions).not.toHaveBeenCalled();
});

test.each(["ab", " ab "])("query %p at exactly 2 characters reaches WordPress", async (q) => {
  jest.mocked(getSearchSuggestions).mockResolvedValue({ suggestions: [], degraded: false });
  await GET(request(q));
  expect(getSearchSuggestions).toHaveBeenCalledWith("ab");
});

test("successful responses are CDN cached while browsers must recheck", async () => {
  jest.mocked(getSearchSuggestions).mockResolvedValue({ suggestions: SUGGESTIONS as never, degraded: false });
  const response = await GET(request("ele"));
  expect(await response.json()).toEqual({ suggestions: SUGGESTIONS });
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
  expect(response.headers.get("Vercel-CDN-Cache-Control")).toBe("max-age=60, stale-while-revalidate=60");
});

test("degraded responses return their suggestions with no-store", async () => {
  jest.mocked(getSearchSuggestions).mockResolvedValue({ suggestions: SUGGESTIONS as never, degraded: true });
  const response = await GET(request("ele"));
  expect(await response.json()).toEqual({ suggestions: SUGGESTIONS });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(response.headers.has("Vercel-CDN-Cache-Control")).toBe(false);
});

test("errors return an empty list with no-store and are logged", async () => {
  jest.mocked(getSearchSuggestions).mockRejectedValue(new Error("upstream unavailable"));
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await GET(request("ele"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ suggestions: [] });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.has("Vercel-CDN-Cache-Control")).toBe(false);
    expect(log).toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});

test("the query is normalized before it reaches WordPress", async () => {
  jest.mocked(getSearchSuggestions).mockResolvedValue({ suggestions: [], degraded: false });
  await GET(request("  Biden’s   PLAN  "));
  expect(getSearchSuggestions).toHaveBeenCalledWith("biden's plan");
  await GET(request("x".repeat(300)));
  expect(getSearchSuggestions).toHaveBeenLastCalledWith("x".repeat(100));
});

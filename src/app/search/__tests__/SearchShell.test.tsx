/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SearchShell from "../SearchShell";
import { clearSuggestionMemo } from "../../components/SearchSuggestions/useSearchSuggestions";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

const mockSkeleton = jest.fn();
jest.mock("../SearchResultsSkeleton", () => ({
  __esModule: true,
  default: ({ query }: { query: string }) => {
    mockSkeleton(query);
    return <div role="status">Searching for “{query}”…</div>;
  },
}));

type Suggestion = { type: "article" | "topic"; label: string; href: string };

const article = (n: number, label = `Climate story ${n}`): Suggestion => ({
  type: "article",
  label,
  href: `/world/article/climate-${n}`,
});

const response = (suggestions: Suggestion[]) => ({
  ok: true,
  headers: { get: () => null },
  json: async () => ({ suggestions }),
});

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

const fetchMock = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  clearSuggestionMemo();
  mockPush.mockReset();
  mockSkeleton.mockReset();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  jest.useRealTimers();
});

const setup = (query = "") => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const utils = render(<SearchShell query={query}><p>results</p></SearchShell>);
  return { user, input: screen.getByRole("combobox"), ...utils };
};

const flushDebounce = () => act(async () => { await jest.advanceTimersByTimeAsync(300); });

test("typing shows at most 5 suggestions after the debounce, with one request", async () => {
  fetchMock.mockResolvedValue(response([1, 2, 3, 4, 5, 6, 7].map((n) => article(n))));
  const { user, input } = setup();
  await user.type(input, "Clim");
  expect(fetchMock).not.toHaveBeenCalled();
  await flushDebounce();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe("/api/search-suggest?q=clim");
  expect(screen.getAllByRole("option")).toHaveLength(5);
  expect(input).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("5 suggestions")).toBeInTheDocument();
  // Matched substring is bolded without injecting HTML.
  expect(screen.getAllByRole("option")[0].querySelector("strong")).toHaveTextContent("Clim");
});

test("nothing is fetched or shown under 2 characters", async () => {
  const { user, input } = setup();
  await user.type(input, "c");
  await flushDebounce();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByRole("option")).toBeNull();
  expect(screen.queryByText(/suggestions/i)).toBeNull();
});

test("arrow keys + Enter select a suggestion and navigate without submitting the form", async () => {
  fetchMock.mockResolvedValue(response([article(1), article(2), article(3)]));
  const { user, input } = setup();
  await user.type(input, "clim");
  await flushDebounce();

  await user.keyboard("{ArrowDown}{ArrowDown}");
  const options = screen.getAllByRole("option");
  expect(options[1]).toHaveAttribute("aria-selected", "true");
  expect(input).toHaveAttribute("aria-activedescendant", options[1].id);

  // 1 -> 0 -> wraps to the last row.
  await user.keyboard("{ArrowUp}{ArrowUp}");
  expect(screen.getAllByRole("option")[2]).toHaveAttribute("aria-selected", "true");

  await user.keyboard("{Enter}");
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith("/world/article/climate-3");
  expect(screen.queryByRole("option")).toBeNull();
  // Articles navigate outside a transition, so the typed text is never shown in a skeleton.
  expect(mockSkeleton).not.toHaveBeenCalled();
});

test("clicking a topic fills the input and navigates to its search", async () => {
  fetchMock.mockResolvedValue(response([
    { type: "topic", label: "Climate Change", href: "/search?q=Climate+Change" },
  ]));
  const { user, input } = setup();
  await user.type(input, "clim");
  await flushDebounce();

  const [option] = screen.getAllByRole("option");
  expect(option).toHaveTextContent("Climate ChangeTopic");
  await user.click(option);
  expect(mockPush).toHaveBeenCalledWith("/search?q=Climate+Change");
  expect(input).toHaveValue("Climate Change");
  expect(input).toHaveFocus();
  expect(screen.queryByRole("option")).toBeNull();
  // Topics run a search, so the pending skeleton names the topic, not the typed text.
  expect(mockSkeleton).toHaveBeenCalledWith("Climate Change");
  expect(mockSkeleton).not.toHaveBeenCalledWith("clim");
});

test("Enter with no highlighted row runs the normal search", async () => {
  fetchMock.mockResolvedValue(response([article(1)]));
  const { user, input } = setup();
  await user.type(input, "clim");
  await flushDebounce();

  await user.keyboard("{Enter}");
  expect(mockPush).toHaveBeenCalledWith("/search?q=clim");
  expect(screen.queryByRole("option")).toBeNull();
});

test("Escape closes the list without clearing the input", async () => {
  fetchMock.mockResolvedValue(response([article(1)]));
  const { user, input } = setup();
  await user.type(input, "clim");
  await flushDebounce();
  expect(screen.getAllByRole("option")).toHaveLength(1);

  const escape = fireEvent.keyDown(input, { key: "Escape" });
  expect(escape).toBe(false); // default prevented
  expect(input).toHaveValue("clim");
  expect(screen.queryByRole("option")).toBeNull();
  expect(input).toHaveAttribute("aria-expanded", "false");
});

test("a completed query with no matches shows 'No suggestions' and Enter still searches", async () => {
  fetchMock.mockResolvedValue(response([]));
  const { user, input } = setup();
  await user.type(input, "zzqx");
  await flushDebounce();
  expect(screen.getAllByText("No suggestions").length).toBeGreaterThan(0);
  await user.keyboard("{Enter}");
  expect(mockPush).toHaveBeenCalledWith("/search?q=zzqx");
});

test("a navigation-driven value change does not open the list", async () => {
  const { rerender, input } = setup("ab");
  rerender(<SearchShell query="climate policy"><p>results</p></SearchShell>);
  expect(input).toHaveValue("climate policy");
  await flushDebounce();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByRole("option")).toBeNull();
  expect(input).toHaveAttribute("aria-expanded", "false");
});

test("navigation while the list is open closes it and fetches nothing new", async () => {
  fetchMock.mockResolvedValue(response([article(1)]));
  const { user, rerender, input } = setup();
  await user.type(input, "clim");
  await flushDebounce();
  expect(screen.getAllByRole("option")).toHaveLength(1);

  rerender(<SearchShell query="trade war"><p>results</p></SearchShell>);
  await flushDebounce();
  expect(input).toHaveValue("trade war");
  expect(screen.queryByRole("option")).toBeNull();
  expect(input).toHaveAttribute("aria-expanded", "false");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("Enter during IME composition is ignored", async () => {
  fetchMock.mockResolvedValue(response([article(1), article(2)]));
  const { user, input } = setup();
  await user.type(input, "clim");
  await flushDebounce();
  await user.keyboard("{ArrowDown}");

  const composing = fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(composing).toBe(true); // not prevented
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.getAllByRole("option")).toHaveLength(2);
});

test("a stale response does not overwrite a newer one", async () => {
  const first = deferred();
  const second = deferred();
  fetchMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { user, input } = setup();

  await user.type(input, "cl");
  await flushDebounce();
  await user.type(input, "i");
  await flushDebounce();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect((fetchMock.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true);

  await act(async () => { second.resolve(response([article(2, "Climbing newer")])); });
  await act(async () => { first.resolve(response([article(1, "Clear older")])); });

  const options = screen.getAllByRole("option");
  expect(options).toHaveLength(1);
  expect(options[0]).toHaveTextContent("Climbing newer");
});

test("an aborted request counts as still loading and is never memoized", async () => {
  const pending: Array<{ url: string; resolve: (value: unknown) => void }> = [];
  fetchMock.mockImplementation((url: string, init: RequestInit) =>
    new Promise((resolve, reject) => {
      pending.push({ url, resolve });
      init.signal?.addEventListener("abort", () =>
        reject(new DOMException("Aborted", "AbortError"))
      );
    })
  );
  const { user, input } = setup();
  await user.type(input, "cl");
  await flushDebounce();
  await user.type(input, "i");
  await flushDebounce();

  expect(screen.getByText("Loading suggestions…")).toBeInTheDocument();
  expect(screen.queryByText("No suggestions")).toBeNull();

  await act(async () => { pending[1].resolve(response([article(1, "Climate")])); });
  expect(screen.getAllByRole("option")).toHaveLength(1);

  await user.keyboard("{Backspace}");
  await flushDebounce();
  expect(pending.map((p) => p.url)).toEqual([
    "/api/search-suggest?q=cl",
    "/api/search-suggest?q=cli",
    "/api/search-suggest?q=cl",
  ]);
});

test("no-store responses and failures are shown but not memoized", async () => {
  fetchMock
    .mockResolvedValueOnce({ ...response([article(1)]), headers: { get: () => "no-store" } })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ok: false, headers: { get: () => null }, json: async () => ({}) })
    .mockResolvedValue(response([article(2)]));
  const { user, input } = setup();

  await user.type(input, "clim");
  await flushDebounce();
  expect(screen.getAllByRole("option")).toHaveLength(1);

  await user.keyboard("{Backspace}");
  await flushDebounce();
  expect(screen.getAllByText("No suggestions").length).toBeGreaterThan(0);

  await user.type(input, "m");
  await flushDebounce();
  expect(screen.getAllByText("No suggestions").length).toBeGreaterThan(0);

  await user.keyboard("{Backspace}");
  await flushDebounce();
  expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
    "/api/search-suggest?q=clim",
    "/api/search-suggest?q=cli",
    "/api/search-suggest?q=clim",
    "/api/search-suggest?q=cli",
  ]);
  expect(screen.getAllByRole("option")).toHaveLength(1);
});

test("deleting back under 2 characters hides the list", async () => {
  fetchMock.mockResolvedValue(response([article(1)]));
  const { user, input } = setup();
  await user.type(input, "cli");
  await flushDebounce();
  expect(screen.getAllByRole("option")).toHaveLength(1);
  await user.keyboard("{Backspace}{Backspace}");
  expect(screen.queryByRole("option")).toBeNull();
  expect(screen.queryByText(/suggestion/i)).toBeNull();
  expect(input).toHaveAttribute("aria-expanded", "false");
});

test("completed responses are memoized for the session", async () => {
  fetchMock.mockResolvedValue(response([article(1)]));
  const { user, input } = setup();
  await user.type(input, "clim");
  await flushDebounce();
  await user.keyboard("{Backspace}");
  await flushDebounce();
  await user.type(input, "m");
  await flushDebounce();
  expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
    "/api/search-suggest?q=clim",
    "/api/search-suggest?q=cli",
  ]);
});

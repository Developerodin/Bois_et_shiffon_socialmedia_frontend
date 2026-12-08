// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Page = { opportunities: { id: string }[]; nextCursor: string | null; total: number };
const m = vi.hoisted(() => ({
  page: null as unknown,
  reload: async () => {},
  request: vi.fn(),
}));
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  // Page 1 is what the test sets; the facets and the agents list never answer.
  useJob: (url: string) => ({ data: url.includes("facets=0") ? m.page : null, failed: false, reload: m.reload }),
  fetchShared: () => Promise.resolve(),
  sharedResponse: () => undefined,
}));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: m.request }));

import { useIdeasPages } from "@/components/workspace/use-ideas-pages";

const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `i${from + i}` }));
const page1 = (): Page => ({ opportunities: ids(0, 20), nextCursor: "c1", total: 100 });
const filter = { status: "review" as const, platforms: [] };
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

describe("useIdeasPages: loaded and settling (load on scroll)", () => {
  it("counts page 1 and the Load more pages, and settles while an action's refetch is pending or running", async () => {
    m.page = page1();
    const { result, rerender } = renderHook(() => useIdeasPages<{ id: string }>("/b", filter));
    expect(result.current.loaded).toBe(20);
    expect(result.current.settling).toBe(false);

    m.request.mockResolvedValueOnce({ opportunities: ids(20, 20), nextCursor: "c2", total: 100 });
    await act(() => result.current.loadMore());
    expect(result.current.loaded).toBe(40);
    expect(result.current.settling).toBe(false);

    // An action: the pages are stale until page 1 answers again and they are fetched again.
    await act(() => result.current.refresh(true));
    expect(result.current.settling).toBe(true);
    const refetch = deferred<Page>();
    m.request.mockReturnValueOnce(refetch.promise);
    m.page = page1(); // page 1's new answer
    rerender();
    await waitFor(() => expect(m.request).toHaveBeenCalledTimes(2));
    expect(result.current.settling).toBe(true);
    await act(async () => refetch.resolve({ opportunities: ids(20, 20), nextCursor: "c2", total: 100 }));
    expect(result.current.settling).toBe(false);
    expect(result.current.loaded).toBe(40);
  });

  it("a poll's refetch that fails stops settling (the pages stay, the next poll tries again)", async () => {
    m.request.mockReset();
    m.page = page1();
    const { result, rerender } = renderHook(() => useIdeasPages<{ id: string }>("/b", filter));
    m.request.mockResolvedValueOnce({ opportunities: ids(20, 20), nextCursor: "c2", total: 100 });
    await act(() => result.current.loadMore());
    // The poll: page 1's total moved, so the pages are fetched again; that fetch fails.
    const refetch = deferred<Page>();
    m.request.mockReturnValueOnce(refetch.promise);
    m.page = { ...page1(), total: 101 };
    rerender();
    await waitFor(() => expect(result.current.settling).toBe(true));
    await act(async () => refetch.reject(new Error("offline")));
    expect(result.current.settling).toBe(false);
    expect(result.current.loaded).toBe(40);
  });
});

// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
import { useLoadOnScroll } from "@/components/workspace/use-load-on-scroll";
import { autoLoadOn } from "@/lib/ideas-filter";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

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

const cursorOf = (call: unknown[]) => new URL(String(call[0]), "http://x").searchParams;
const pageOf = (from: number, cursor: string | null): Page => ({ opportunities: ids(from, 20), nextCursor: cursor, total: 100 });

describe("useIdeasPages: an action settling (the debounce window)", () => {
  beforeEach(() => m.request.mockReset());

  it("hide() settles until the action's refresh has finished, succeeded or failed", async () => {
    m.page = page1();
    const read = deferred<void>();
    m.reload = () => read.promise;
    const { result } = renderHook(() => useIdeasPages<{ id: string }>("/b", filter));
    expect(result.current.settling).toBe(false);
    act(() => result.current.hide(["i3"])); // the action's request is out
    expect(result.current.settling).toBe(true);
    let done!: Promise<void>;
    act(() => void (done = result.current.refresh(true)));
    expect(result.current.settling).toBe(true);
    await act(async () => (read.reject(new Error("offline")), await done));
    expect(result.current.settling).toBe(false);
    m.reload = async () => {};
  });

  it("a Load more answering after an action marked the pages stale keeps them stale, so they are fetched again", async () => {
    m.page = page1();
    const { result, rerender } = renderHook(() => useIdeasPages<{ id: string }>("/b", filter));
    m.request.mockResolvedValueOnce(pageOf(20, "c2"));
    await act(() => result.current.loadMore());
    const third = deferred<Page>();
    m.request.mockReturnValueOnce(third.promise);
    let loading!: Promise<void>;
    act(() => void (loading = result.current.loadMore()));
    await act(() => result.current.refresh(true)); // the action's read, while that page loads
    await act(async () => (third.resolve(pageOf(40, "c3")), await loading));
    expect(result.current.loaded).toBe(60);
    expect(result.current.settling).toBe(true);
    m.request.mockResolvedValueOnce({ opportunities: ids(20, 40), nextCursor: "c3", total: 99 });
    m.page = { ...page1(), total: 99 };
    rerender();
    await waitFor(() => expect(m.request).toHaveBeenCalledTimes(3));
    const q = cursorOf(m.request.mock.calls[2]!);
    expect([q.get("cursor"), q.get("limit")]).toEqual(["c1", "40"]);
    await waitFor(() => expect(result.current.settling).toBe(false));
  });

  it("a stale tail whose refetch fails stays settling until a later page 1 answer", async () => {
    m.page = page1();
    const { result, rerender } = renderHook(() => useIdeasPages<{ id: string }>("/b", filter));
    m.request.mockResolvedValueOnce(pageOf(20, "c2"));
    await act(() => result.current.loadMore());
    await act(() => result.current.refresh(true));
    m.request.mockRejectedValueOnce(new Error("offline"));
    m.page = page1();
    rerender();
    await waitFor(() => expect(m.request).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(result.current.settling).toBe(true);
    m.request.mockResolvedValueOnce(pageOf(20, "c2"));
    m.page = page1(); // the next poll
    rerender();
    await waitFor(() => expect(result.current.settling).toBe(false));
  });

  it("an old filter's Load more failing doesn't mark the new filter's list failed", async () => {
    m.page = page1();
    const { result, rerender } = renderHook(({ f }) => useIdeasPages<{ id: string }>("/b", f), { initialProps: { f: filter as { status: "review" | "shortlisted"; platforms: string[] } } });
    const old = deferred<Page>();
    m.request.mockReturnValueOnce(old.promise);
    let loading!: Promise<void>;
    act(() => void (loading = result.current.loadMore()));
    rerender({ f: { status: "shortlisted", platforms: [] } });
    await act(async () => (old.reject(new Error("boom")), await loading));
    expect(result.current.more).toBe("idle");
  });
});

describe("load on scroll with an action near the end of the list", () => {
  let scroller: HTMLDivElement;
  let sentinel: HTMLDivElement;
  const place = (el: HTMLElement, top: number) => (el.getBoundingClientRect = () => ({ top, bottom: top + 1, left: 0, right: 400, width: 400, height: 1, x: 0, y: top, toJSON: () => ({}) }) as DOMRect);
  beforeEach(() => {
    m.request.mockReset();
    StubIntersectionObserver.reset();
    vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
    scroller = document.createElement("div");
    scroller.setAttribute("data-peek-body", "");
    sentinel = document.createElement("div");
    scroller.append(sentinel);
    document.body.append(scroller);
    scroller.getBoundingClientRect = () => ({ top: 0, bottom: 600, left: 0, right: 400, width: 400, height: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    place(sentinel, 3000);
  });
  afterEach(() => {
    scroller.remove();
    vi.unstubAllGlobals();
  });

  it("a bulk Dismiss that pulls the end into view loads no page until its re-read and refetch are done", async () => {
    m.page = page1();
    const { result, rerender } = renderHook(() => {
      const p = useIdeasPages<{ id: string }>("/b", filter);
      const ref = useLoadOnScroll(autoLoadOn(p), p.loadMore);
      return { p, ref };
    });
    act(() => result.current.ref(sentinel));
    m.request.mockResolvedValueOnce(pageOf(20, "c2"));
    await act(() => result.current.p.loadMore());
    expect(m.request).toHaveBeenCalledTimes(1);

    // Bulk Dismiss of the 20 loaded at the end: hidden at once, the list shrinks, the end comes into view.
    act(() => result.current.p.hide(ids(20, 20).map((o) => o.id)));
    place(sentinel, 500);
    act(() => StubIntersectionObserver.last().trigger([{ isIntersecting: true }]));
    expect(m.request).toHaveBeenCalledTimes(1);
    // Its request answered: refresh() waits REFRESH_DEBOUNCE_MS, then reads.
    let done!: Promise<void>;
    act(() => void (done = result.current.p.refresh()));
    act(() => StubIntersectionObserver.last().trigger([{ isIntersecting: true }]));
    expect(m.request).toHaveBeenCalledTimes(1);
    await act(() => done);
    expect(result.current.p.settling).toBe(true); // stale, until page 1 answers and the pages are fetched again

    // Page 1 answers (the 20 are gone): one refetch of the loaded pages from its cursor, then scrolling goes on.
    m.request.mockResolvedValueOnce(pageOf(40, "c2b"));
    m.request.mockResolvedValue(pageOf(60, null));
    m.page = { ...page1(), total: 80 };
    rerender();
    await waitFor(() => expect(m.request).toHaveBeenCalledTimes(3));
    const refetch = cursorOf(m.request.mock.calls[1]!);
    expect([refetch.get("cursor"), refetch.get("limit")]).toEqual(["c1", "20"]);
    const next = cursorOf(m.request.mock.calls[2]!);
    expect(next.get("cursor")).toBe("c2b");
  });
});

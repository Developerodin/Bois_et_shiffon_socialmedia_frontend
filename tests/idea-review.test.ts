// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

const m = vi.hoisted(() => ({
  pages: {} as Record<string, unknown>,
  setFilter: vi.fn(),
  refresh: vi.fn(async () => {}),
  hide: vi.fn(),
  unhide: vi.fn(),
  loadMore: vi.fn(async () => {}),
  /** The server: answers by method and url. */
  answer: vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>(),
}));
vi.mock("@/components/workspace/use-ideas-pages", () => ({
  useIdeasFilter: () => [{ status: "review", platforms: [], sort: "fit" }, m.setFilter],
  useIdeasPages: () => m.pages,
}));
vi.mock("@/components/settings/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/settings/api")>();
  return { ...real, request: (url: string, init?: RequestInit) => m.answer(url, init) };
});
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "", zones: { brand: "UTC" } }) }));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: () => null }));
vi.mock("next/navigation", () => { const router = { push: () => {} }; return { useRouter: () => router }; });
vi.mock("@/components/ui/toast", () => ({ toast: vi.fn() }));

import { ApiError } from "@/components/settings/api";
import { ScoutIdeaList } from "@/components/agents/drawer/idea-list";
import { Peek } from "@/components/workspace/peek";
import { CHANGED_SINCE_SEEN, REFUSED_NOW } from "@/components/agents/drawer/idea-actions";

class NoResize {
  observe() {}
  disconnect() {}
}
const idea = (id: string, extra: object = {}) => ({
  id, title: `Idea ${id}`, summary: "s", angle: "a", reason: "r", decision: "RECOMMEND", status: "NEW", channels: [], score: 50,
  sources: [], createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", products: [], signals: [], ...extra,
});
const IDS = ["a", "b", "c", "d", "e"];
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
  vi.stubGlobal("ResizeObserver", NoResize);
  localStorage.clear();
  for (const f of [m.setFilter, m.refresh, m.loadMore]) f.mockClear();
  // As the real hook: hidden rows leave the list's items, and come back (as loaded, stale) on unhide.
  const stash = new Map<string, unknown>();
  m.hide.mockReset();
  m.hide.mockImplementation((ids: string[]) => {
    const items = m.pages.items as { id: string }[];
    for (const o of items) if (ids.includes(o.id)) stash.set(o.id, o);
    m.pages = { ...m.pages, items: items.filter((o) => !ids.includes(o.id)), hiddenCount: (m.pages.hiddenCount as number) + ids.length };
  });
  m.unhide.mockReset();
  m.unhide.mockImplementation((ids: string[]) => {
    const back = ids.filter((id) => stash.has(id));
    m.pages = { ...m.pages, items: [...back.map((id) => stash.get(id)), ...(m.pages.items as unknown[])], hiddenCount: (m.pages.hiddenCount as number) - back.length };
  });
  m.answer.mockReset();
  m.answer.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return { ok: true, changed: [{ id: url.split("/").pop(), from: "NEW" }] };
    if (init?.method === "POST") return { ok: true, changed: [] };
    return { opportunities: [], nextCursor: null };
  });
  m.pages = {
    items: IDS.map((id) => idea(id)), hiddenCount: 0, loaded: 5, settling: false, hide: m.hide, unhide: m.unhide, total: 5, nextCursor: null,
    facets: { tabs: { review: 5, shortlisted: 0, snoozed: 0, planned: 0, history: 0 }, stale: 0, shortlistedFree: 0, platforms: [], unassigned: 0 },
    hasMore: false, more: "idle", loadMore: m.loadMore, failed: false, sortRefused: false, updating: false, reload: async () => {}, refresh: m.refresh,
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const onClose = vi.fn();
const list = (perms = ["brand.read", "content.create"]) => createElement(ScoutIdeaList, { base: "/b", workspaceId: "w", brandId: "b", perms, agent: null, onOpenPost: () => {}, onRan: () => {} });
function mount(perms?: string[]) {
  onClose.mockClear();
  return render(createElement(Peek, { open: true, title: "Scout", crumb: "Agents", onClose, onExited: () => {}, asideRef: createRef<HTMLElement>() } as never, list(perms)));
}
const title = () => document.querySelector<HTMLElement>("[data-review-title]")!;
const press = (el: Element, key: string, mods: object = {}) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mods });
  act(() => void el.dispatchEvent(e));
  return e;
};
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const patches = () => m.answer.mock.calls.filter(([, init]) => init?.method === "PATCH");
async function enter(from?: string) {
  if (from) act(() => document.querySelector<HTMLElement>(`[data-idea-id="${from}"]`)!.focus());
  fireEvent.click(screen.getByRole("button", { name: /^Review ideas/ }));
  await flush();
}

describe("Scout's review mode", () => {
  it("opens at the focused card, with its place in the tab, and focuses its title", async () => {
    mount();
    await enter("c");
    expect(title().textContent).toBe("Idea c");
    expect(document.activeElement).toBe(title());
    expect(screen.getByText("3 of 5")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Ideas", hidden: true }).closest("[hidden]")).toBeTruthy();
  });

  it("Escape leaves review without closing the peek, back on the card review was on, the scroll offset restored", async () => {
    mount();
    const body = document.querySelector<HTMLElement>("[data-peek-body]")!;
    body.scrollTop = 120;
    await enter("b");
    body.scrollTop = 0;
    press(title(), "ArrowRight");
    press(title(), "Escape");
    await flush();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector("[data-review-title]")).toBeNull();
    expect(body.scrollTop).toBe(120);
    expect(document.activeElement).toBe(document.querySelector('[data-idea-id="c"]'));
  });

  it("Escape from review's own button leaves review too, never the drawer", async () => {
    mount();
    await enter();
    press(screen.getByRole("button", { name: "Next idea" }), "Escape");
    await flush();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector("[data-review-title]")).toBeNull();
  });

  it("decides by key with the status it saw, moves on and focuses the next title; no list read until leaving, then one", async () => {
    mount();
    await enter();
    press(title(), "s");
    await flush();
    press(title(), "d");
    await flush();
    expect(patches().map(([url, init]) => [url, JSON.parse(String(init!.body))])).toEqual([
      ["/b/opportunities/a", { action: "shortlist", expect: "NEW" }],
      ["/b/opportunities/b", { action: "dismiss", expect: "NEW" }],
    ]);
    expect(title().textContent).toBe("Idea c");
    expect(document.activeElement).toBe(title());
    expect(screen.getByText("2 decided · 0 skipped")).toBeTruthy();
    expect(m.hide).toHaveBeenCalledWith(["a"]);
    expect(m.refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: /Back to the list/ })[0]!);
    await flush();
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("moves on with a message on either 409, and keeps the idea on any other failure", async () => {
    mount();
    await enter();
    m.answer.mockImplementationOnce(async () => { throw new ApiError(409, CHANGED_SINCE_SEEN, undefined, { detail: CHANGED_SINCE_SEEN, ids: ["a"] }); });
    press(title(), "s");
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("Someone changed this idea meanwhile.");
    expect(title().textContent).toBe("Idea b");
    m.answer.mockImplementationOnce(async () => { throw new ApiError(409, REFUSED_NOW, undefined, { detail: REFUSED_NOW, ids: ["b"] }); });
    press(title(), "s");
    await flush();
    expect(screen.getByRole("alert").textContent).toMatch(/^This idea can't take that now/);
    expect(title().textContent).toBe("Idea c");
    m.answer.mockImplementationOnce(async () => { throw new ApiError(500, "Server error"); });
    press(title(), "s");
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("Server error");
    expect(title().textContent).toBe("Idea c");
    expect(screen.getByText("0 decided · 0 skipped · 2 changed elsewhere")).toBeTruthy();
  });

  it("Ctrl+Z on the title undoes the last decision (prevented); with nothing to undo it is left alone", async () => {
    mount();
    await enter();
    expect(press(title(), "z", { ctrlKey: true }).defaultPrevented).toBe(false);
    press(title(), "s");
    await flush();
    const e = press(title(), "z", { ctrlKey: true });
    await flush();
    expect(e.defaultPrevented).toBe(true);
    const undoCall = m.answer.mock.calls.find(([url, init]) => url === "/b/opportunities/bulk" && init?.method === "POST")!;
    expect(JSON.parse(String(undoCall[1]!.body))).toEqual({ ids: ["a"], action: "restore", expect: "SHORTLISTED" });
    expect(title().textContent).toBe("Idea a");
    expect(document.activeElement).toBe(title());
    expect(screen.getByText("0 decided · 0 skipped")).toBeTruthy();
  });

  it("Ctrl+Z in the Snooze date field is the field's own: not prevented, nothing undone", async () => {
    mount();
    await enter();
    press(title(), "d");
    await flush();
    // The Snooze menu's date form, inside the card.
    const input = document.createElement("input");
    title().parentElement!.appendChild(input);
    const e = press(input, "z", { ctrlKey: true });
    await flush();
    expect(e.defaultPrevented).toBe(false);
    expect(m.answer.mock.calls.some(([url]) => url === "/b/opportunities/bulk")).toBe(false);
  });

  it("after Undo of a re-check, the next decision expects the status Undo left (New), not the old one", async () => {
    m.pages = { ...m.pages, items: [idea("a", { status: "NEEDS_REFRESH" }), idea("b")] };
    m.answer.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return { ok: true, changed: [{ id: "a", from: "NEEDS_REFRESH" }] };
      return { ok: true, changed: [] };
    });
    mount();
    await enter();
    press(title(), "d");
    await flush();
    press(title(), "z", { ctrlKey: true });
    await flush();
    press(title(), "d");
    await flush();
    expect(JSON.parse(String(patches()[1]![1]!.body))).toEqual({ action: "dismiss", expect: "NEW" });
  });

  it("fetches on from the list's cursor when 3 ideas remain, never through the list's Load more; scroll loading is off", async () => {
    m.pages = { ...m.pages, nextCursor: "C1", hasMore: true };
    m.answer.mockImplementation(async (url: string, init?: RequestInit) => {
      if (!init) return { opportunities: [idea("e"), idea("f")], nextCursor: null };
      return { ok: true, changed: [] };
    });
    StubIntersectionObserver.reset();
    mount();
    await enter("b");
    await flush();
    const gets = m.answer.mock.calls.filter(([, init]) => !init);
    expect(gets).toHaveLength(1);
    expect(gets[0]![0]).toContain("cursor=C1");
    expect(m.loadMore).not.toHaveBeenCalled();
    const sentinel = document.querySelector("[data-ideas-sentinel]")!;
    sentinel.getBoundingClientRect = () => ({ top: 100, bottom: 101, width: 300, height: 1 }) as DOMRect;
    for (const io of StubIntersectionObserver.instances.filter((x) => x.targets.has(sentinel))) await act(async () => io.trigger([{ target: sentinel, isIntersecting: true }] as never));
    expect(m.loadMore).not.toHaveBeenCalled();
    // b, c, d, e from the list, then f from the fetch (e once).
    for (let i = 0; i < 4; i++) press(title(), "ArrowRight");
    expect(title().textContent).toBe("Idea f");
    expect(screen.getByText("6 of 6")).toBeTruthy();
  });

  it("notes new ideas only when the polled total rises, never from decisions on ideas review fetched itself", async () => {
    m.pages = { ...m.pages, items: [idea("a"), idea("b")], total: 5, nextCursor: "C1", hasMore: true };
    m.answer.mockImplementation(async (url: string, init?: RequestInit) => {
      if (!init) return { opportunities: [idea("c"), idea("d"), idea("e")], nextCursor: null };
      return { ok: true, changed: [{ id: url.split("/").pop(), from: "NEW" }] };
    });
    const r = mount();
    await enter();
    for (let i = 0; i < 4; i++) {
      press(title(), "s");
      await flush();
    }
    expect(screen.queryByText(/arrived/)).toBeNull();
    // The poll: the four decisions went (5 → 1), then a Scout run added 3 (→ 4).
    m.pages = { ...m.pages, total: 1 };
    r.rerender(createElement(Peek, { open: true, title: "Scout", crumb: "Agents", onClose, onExited: () => {}, asideRef: createRef<HTMLElement>() } as never, list()));
    await flush();
    expect(screen.queryByText(/arrived/)).toBeNull();
    m.pages = { ...m.pages, total: 4 };
    r.rerender(createElement(Peek, { open: true, title: "Scout", crumb: "Agents", onClose, onExited: () => {}, asideRef: createRef<HTMLElement>() } as never, list()));
    await flush();
    expect(screen.getByText("3 new ideas arrived since you started: they're in the list, not in this review")).toBeTruthy();
  });

  it("closing the drawer mid-review reads at once after a decision, and not without one", async () => {
    const first = mount();
    await enter();
    first.unmount();
    expect(m.refresh).not.toHaveBeenCalled();
    const second = mount();
    await enter();
    press(title(), "s");
    await flush();
    second.unmount();
    expect(m.refresh).toHaveBeenCalledTimes(1);
    expect(m.refresh).toHaveBeenCalledWith(true);
  });

  it("ends with what was walked, and offers the skipped ones", async () => {
    mount();
    await enter("d");
    press(title(), "s");
    await flush();
    press(title(), "ArrowRight");
    await flush();
    expect(screen.getByText("You've been through 2 of 5: 1 decided, 1 skipped.")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Back to the list");
    fireEvent.click(screen.getByRole("button", { name: "Review the skipped ones" }));
    await flush();
    expect(title().textContent).toBe("Idea e");
  });

  it("ignores the arrow keys while a decision is out, so its answer moves on once", async () => {
    let answer!: (v: unknown) => void;
    m.answer.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    mount();
    await enter();
    press(title(), "s");
    const right = press(title(), "ArrowRight");
    expect(right.defaultPrevented).toBe(true);
    press(title(), "ArrowRight");
    expect(title().textContent).toBe("Idea a");
    await act(async () => answer({ ok: true, changed: [{ id: "a", from: "NEW" }] }));
    await flush();
    expect(title().textContent).toBe("Idea b");
    expect(screen.getByText("1 decided · 0 skipped")).toBeTruthy();
  });

  it("keeps ideas changed elsewhere apart: counted on their own, never offered again with the skipped ones", async () => {
    mount();
    await enter("c");
    m.answer.mockImplementationOnce(async () => { throw new ApiError(409, CHANGED_SINCE_SEEN, undefined, { detail: CHANGED_SINCE_SEEN, ids: ["c"] }); });
    press(title(), "s");
    await flush();
    expect(screen.getByText("0 decided · 0 skipped · 1 changed elsewhere")).toBeTruthy();
    press(title(), "ArrowRight");
    press(title(), "ArrowRight");
    await flush();
    expect(screen.getByText("You've been through 3 of 5: 0 decided, 2 skipped, 1 changed elsewhere.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review the skipped ones" }));
    await flush();
    expect(title().textContent).toBe("Idea d");
    press(title(), "ArrowRight");
    expect(title().textContent).toBe("Idea e");
  });

  it("keeps focus in review at the end while the next page loads, so its keys still work", async () => {
    m.pages = { ...m.pages, items: [idea("a")], nextCursor: "C1", hasMore: true };
    m.answer.mockImplementation((_url: string, init?: RequestInit) => (init ? Promise.resolve({ ok: true, changed: [] }) : new Promise(() => {})));
    mount();
    await enter();
    press(title(), "ArrowRight");
    await flush();
    expect(screen.getByText("Loading more ideas…")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Review ideas" }));
    press(document.activeElement!, "Escape");
    await flush();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector("[data-review-title]")).toBeNull();
  });

  it("leaving from the end screen goes back to the last idea walked that is still in the list", async () => {
    mount();
    await enter("d");
    press(title(), "ArrowRight");
    press(title(), "s");
    await flush();
    fireEvent.click(screen.getAllByRole("button", { name: "Back to the list" }).at(-1)!);
    await flush();
    expect(document.activeElement).toBe(document.querySelector('[data-idea-id="d"]'));
  });

  it("shows no Undo toast for review's decisions: review's own Undo takes the last one back", async () => {
    const { toast } = await import("@/components/ui/toast");
    vi.mocked(toast).mockClear();
    mount();
    await enter();
    press(title(), "s");
    await flush();
    expect(toast).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Undo" }).hasAttribute("disabled")).toBe(false);
  });

  it("hides the Review button from someone who can't decide", () => {
    mount(["brand.read"]);
    expect(screen.queryByRole("button", { name: /^Review ideas/ })).toBeNull();
  });
});

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

const m = vi.hoisted(() => ({ pages: {} as Record<string, unknown>, setFilter: vi.fn() }));
vi.mock("@/components/workspace/use-ideas-pages", () => ({
  useIdeasFilter: () => [{ status: "review", platforms: ["pinterest"], sort: "best" }, m.setFilter],
  useIdeasPages: () => m.pages,
}));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "", zones: { brand: "UTC" } }) }));
vi.mock("@/components/agents/drawer/idea-card", () => ({
  IdeaCard: ({ o, compact }: { o: { id: string }; compact?: boolean }) => createElement("li", { "data-idea-id": o.id, "data-compact": String(!!compact) }),
  SnoozeMenu: () => null,
}));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: () => null }));
vi.mock("next/navigation", () => { const router = { push: () => {} }; return { useRouter: () => router }; });

import { ScoutIdeaList } from "@/components/agents/drawer/idea-list";
import { PlatformQuickChips } from "@/components/filters/platform-filter";
import { platformOptions, toggleValue } from "@/lib/platform-filter";

class NoResize {
  observe() {}
  disconnect() {}
}
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
  vi.stubGlobal("ResizeObserver", NoResize);
  localStorage.clear();
  m.setFilter.mockReset();
  m.pages = {
    items: [{ id: "i1", title: "One", products: [] }], hiddenCount: 0, loaded: 1, settling: false, hide: () => {}, unhide: () => {}, total: 1,
    facets: { tabs: { review: 1, shortlisted: 0, snoozed: 0, planned: 0, history: 0 }, stale: 0, shortlistedFree: 0, platforms: [{ key: "instagram", count: 34 }, { key: "pinterest", count: 2 }], unassigned: 0 },
    hasMore: false, more: "idle", loadMore: async () => {}, failed: false, updating: false, reload: async () => {}, refresh: async () => {},
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => createElement(ScoutIdeaList, { base: "/b", workspaceId: "w", brandId: "b", perms: ["brand.read"], agent: null, onOpenPost: () => {}, onRan: () => {} });

describe("Cards / Lines in Scout's drawer", () => {
  it("starts on Cards, saves Lines per browser, and a reload reads it", () => {
    const first = render(list());
    expect(document.querySelector("[data-idea-id]")!.getAttribute("data-compact")).toBe("false");
    fireEvent.click(screen.getByRole("radio", { name: "Lines" }));
    expect(localStorage.getItem("scout-ideas.view.v1")).toBe("lines");
    expect(document.querySelector("[data-idea-id]")!.getAttribute("data-compact")).toBe("true");
    first.unmount();
    render(list());
    expect(screen.getByRole("radio", { name: "Lines" })).toHaveProperty("checked", true);
    expect(document.querySelector("[data-idea-id]")!.getAttribute("data-compact")).toBe("true");
  });

  it("an unknown or blocked saved view is Cards", () => {
    localStorage.setItem("scout-ideas.view.v1", "grid");
    const r = render(list());
    expect(screen.getByRole("radio", { name: "Cards" })).toHaveProperty("checked", true);
    r.unmount();
    localStorage.setItem("scout-ideas.view.v1", "lines");
    const blocked = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(list());
    expect(screen.getByRole("radio", { name: "Cards" })).toHaveProperty("checked", true);
    expect(document.querySelector("[data-idea-id]")!.getAttribute("data-compact")).toBe("false");
    blocked.mockRestore();
  });

  it("shows the logo chips and no Active filters row; a chip sets the same filter as the menu", () => {
    render(list());
    expect(screen.queryByRole("list", { name: "Active filters" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Instagram, 34 ideas" }));
    expect(m.setFilter).toHaveBeenCalledWith(expect.objectContaining({ platforms: ["instagram", "pinterest"] }));
  });
});

describe("PlatformQuickChips", () => {
  it("a click calls onChange with toggleValue's result", () => {
    const onChange = vi.fn();
    const options = platformOptions({ platforms: [{ key: "instagram", count: 3 }, { key: "facebook", count: 1 }], unassigned: 0 }, []);
    render(createElement(PlatformQuickChips, { options, selected: ["instagram"], onChange }));
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Facebook, 1 idea" })));
    expect(onChange).toHaveBeenCalledWith(toggleValue(["instagram"], "facebook"));
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Instagram, 3 ideas" })));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
});

describe("the sentinel after the saved view is read", () => {
  it("is observed once mounted, and coming into view loads the next page", async () => {
    const loadMore = vi.fn(async () => {});
    StubIntersectionObserver.reset();
    m.pages = { ...m.pages, hasMore: true, total: 50, loadMore };
    render(list());
    const sentinel = document.querySelector("[data-ideas-sentinel]")!;
    sentinel.getBoundingClientRect = () => ({ top: 100, bottom: 101, width: 300, height: 1 }) as DOMRect;
    const io = StubIntersectionObserver.instances.find((x) => x.targets.has(sentinel));
    expect(io).toBeTruthy();
    await act(async () => io!.trigger([{ target: sentinel, isIntersecting: true }] as never));
    expect(loadMore).toHaveBeenCalled();
  });
});

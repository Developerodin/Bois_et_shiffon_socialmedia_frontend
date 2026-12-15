// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IdeasFilter } from "@/lib/ideas-filter";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

const m = vi.hoisted(() => ({ pages: {} as Record<string, unknown>, filter: {} as IdeasFilter, setFilter: vi.fn() }));
vi.mock("@/components/workspace/use-ideas-pages", () => ({
  useIdeasFilter: () => [m.filter, m.setFilter],
  useIdeasPages: () => m.pages,
}));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "", zones: { brand: "UTC" } }) }));
vi.mock("@/components/agents/drawer/idea-card", () => ({ IdeaCard: ({ o }: { o: { id: string } }) => createElement("li", { "data-idea-id": o.id }), SnoozeMenu: () => null }));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: () => null }));
vi.mock("next/navigation", () => { const router = { push: () => {} }; return { useRouter: () => router }; });

import { ScoutIdeaList } from "@/components/agents/drawer/idea-list";

class NoResize {
  observe() {}
  disconnect() {}
}
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
  vi.stubGlobal("ResizeObserver", NoResize);
  m.setFilter.mockReset();
  m.filter = { status: "review", platforms: [], sort: "fit" };
  m.pages = {
    items: [{ id: "i1", title: "One", products: [] }], hiddenCount: 0, loaded: 1, settling: false, hide: () => {}, unhide: () => {}, total: 1,
    facets: { tabs: { review: 1, shortlisted: 0, snoozed: 0, planned: 0, history: 0 }, stale: 0, shortlistedFree: 0, platforms: [], unassigned: 0 },
    hasMore: false, more: "idle", loadMore: async () => {}, failed: false, sortRefused: false, updating: false, reload: async () => {}, refresh: async () => {},
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => createElement(ScoutIdeaList, { base: "/b", workspaceId: "w", brandId: "b", perms: ["brand.read"], agent: null, onOpenPost: () => {}, onRan: () => {} });
/** Radix opens a menu on a primary-button pointerdown. */
const open = (name: RegExp) => act(() => void fireEvent.pointerDown(screen.getByRole("button", { name }), { button: 0, ctrlKey: false, pointerType: "mouse" }));

describe("Best first in Scout's drawer", () => {
  it("names Best first and Scout's ranking in the sort menu", () => {
    const r = render(list());
    expect(screen.getByRole("button", { name: "Sort: Best first" })).toBeTruthy();
    r.unmount();
    m.filter = { ...m.filter, sort: "best" };
    render(list());
    expect(screen.getByRole("button", { name: "Sort: Scout’s ranking" })).toBeTruthy();
  });

  it("switches to Scout's ranking when the server refuses Best first, keeping the rest of the filter", () => {
    m.filter = { ...m.filter, q: "oak", signal: "product_fit" };
    m.pages = { ...m.pages, failed: true, sortRefused: true };
    render(list());
    expect(m.setFilter).toHaveBeenCalledTimes(1);
    expect(m.setFilter).toHaveBeenCalledWith({ status: "review", platforms: [], sort: "best", q: "oak", signal: "product_fit" });
  });

  it("leaves the filter be on any other failure", () => {
    m.pages = { ...m.pages, failed: true, sortRefused: false };
    render(list());
    expect(m.setFilter).not.toHaveBeenCalled();
  });

  it("offers Strong product fit only on every tab, and Show: Window passed on History only, both counted", () => {
    const r = render(list());
    open(/^Filters/);
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Strong product fit only" }));
    expect(m.setFilter).toHaveBeenLastCalledWith(expect.objectContaining({ signal: "product_fit" }));
    expect(screen.queryByRole("menuitemradio", { name: "Window passed" })).toBeNull();
    r.unmount();
    m.filter = { status: "history", platforms: [], sort: "fit", signal: "product_fit", kind: "expired" };
    render(list());
    expect(screen.getByRole("button", { name: "Filters, 2 on" })).toBeTruthy();
    open(/^Filters/);
    expect(screen.getByRole("menuitemradio", { name: "Window passed" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "All" }));
    expect(m.setFilter).toHaveBeenLastCalledWith(expect.not.objectContaining({ kind: "expired" }));
  });
});

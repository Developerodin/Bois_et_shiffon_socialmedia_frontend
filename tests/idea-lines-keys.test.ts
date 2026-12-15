// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

// Scout's drawer list in Lines with the real IdeaCard: the list's keys and where focus goes.
const m = vi.hoisted(() => ({ pages: {} as Record<string, unknown> }));
vi.mock("@/components/workspace/use-ideas-pages", () => ({
  useIdeasFilter: () => [{ status: "review", platforms: [], sort: "best" }, () => {}],
  useIdeasPages: () => m.pages,
}));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "", zones: { brand: "UTC" } }) }));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: () => null }));
vi.mock("next/navigation", () => { const router = { push: () => {} }; return { useRouter: () => router }; });

import { ScoutIdeaList } from "@/components/agents/drawer/idea-list";

class NoResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}
const idea = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: `Idea ${id}`, summary: "Steps.", angle: "", channels: ["INSTAGRAM_POST"], decision: "RECOMMEND", reason: "r", score: 50, timing: null,
  sources: [], status: "NEW", createdAt: new Date(Date.now() - 86_400_000).toISOString(), updatedAt: "a", products: [], signals: [], ...over,
});
const pages = (items: unknown[]) => ({
  items, hiddenCount: 0, loaded: items.length, settling: false, hide: () => {}, unhide: () => {}, total: items.length,
  facets: { tabs: { review: items.length, shortlisted: 0, snoozed: 0, planned: 0, history: 0 }, stale: 0, shortlistedFree: 0, platforms: [], unassigned: 0 },
  hasMore: false, more: "idle", loadMore: async () => {}, failed: false, updating: false, reload: async () => {}, refresh: async () => {},
});

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
  vi.stubGlobal("ResizeObserver", NoResize);
  localStorage.clear();
  localStorage.setItem("scout-ideas.view.v1", "lines");
  m.pages = pages([idea("a"), idea("b")]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => createElement(ScoutIdeaList, { base: "/b", workspaceId: "w", brandId: "b", perms: ["brand.read", "content.create"], agent: null, onOpenPost: () => {}, onRan: () => {} });
const row = (id: string) => document.querySelector<HTMLElement>(`[data-idea-id="${id}"]`)!;

describe("Lines and the list's keys", () => {
  it("Z on a line opens the full card with its Snooze menu, and Pick a date keeps the form", async () => {
    render(list());
    expect(screen.getByRole("button", { name: /^Idea a,/ }).getAttribute("aria-expanded")).toBe("false");
    act(() => row("a").focus());
    fireEvent.keyDown(row("a"), { key: "z" });
    const pick = await screen.findByRole("menuitem", { name: /Pick a date/ });
    expect(row("a").querySelector("[data-idea-expand]")!.textContent).toContain("Less");
    fireEvent.click(pick);
    expect(await screen.findByLabelText("Snooze Idea a until")).toBeTruthy();
    expect(row("a").querySelector("[data-idea-expand]")!.textContent).toContain("Less");
  });

  it("the line's button opens the card with focus on Less, and Less goes back to the line's button", () => {
    render(list());
    const line = screen.getByRole("button", { name: /^Idea a,/ });
    act(() => line.focus());
    fireEvent.click(line);
    const less = row("a").querySelector<HTMLElement>("[data-idea-expand]")!;
    expect(less.textContent).toContain("Less");
    expect(document.activeElement).toBe(less);
    fireEvent.click(less);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Idea a,/ }));
  });

  it("Enter on the card opens it and leaves focus on the card", () => {
    render(list());
    act(() => row("a").focus());
    fireEvent.keyDown(row("a"), { key: "Enter" });
    expect(row("a").querySelector("[data-idea-expand]")!.textContent).toContain("Less");
    expect(document.activeElement).toBe(row("a"));
  });

  it("never takes focus from the page: a mount, the Lines switch, a new page, a poll or an auto load", () => {
    localStorage.removeItem("scout-ideas.view.v1");
    const r = render(list());
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole("radio", { name: "Lines" })); // the switch
    (document.activeElement as HTMLElement | null)?.blur();
    m.pages = pages([idea("c"), idea("d")]); // a new page 1 (a tab, a chip turned off)
    r.rerender(list());
    m.pages = pages([idea("c"), idea("d", { updatedAt: "b" }), idea("e")]); // a poll bringing a new idea
    r.rerender(list());
    m.pages = pages([idea("c"), idea("d"), idea("e"), idea("f"), idea("g")]); // an auto load
    r.rerender(list());
    expect(row("g").querySelector("[data-idea-expand]")!.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(document.body);
  });
});

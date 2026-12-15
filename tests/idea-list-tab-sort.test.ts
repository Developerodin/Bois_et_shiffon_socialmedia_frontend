// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

// The real filter store (sessionStorage, cleanIdeasFilter); only the pages are stubbed.
const m = vi.hoisted(() => ({ pages: {} as Record<string, unknown> }));
vi.mock("@/components/workspace/use-ideas-pages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/workspace/use-ideas-pages")>()),
  useIdeasPages: () => m.pages,
}));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: () => "", zones: { brand: "UTC" } }) }));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: () => null }));
vi.mock("next/navigation", () => { const router = { push: () => {} }; return { useRouter: () => router }; });

import { ScoutIdeaList } from "@/components/agents/drawer/idea-list";
import { readIdeasFilter, writeIdeasFilter } from "@/lib/ideas-filter";

class NoResize {
  observe() {}
  disconnect() {}
}
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
  vi.stubGlobal("ResizeObserver", NoResize);
  m.pages = {
    items: [], hiddenCount: 0, loaded: 0, settling: false, hide: () => {}, unhide: () => {}, total: 0,
    facets: { tabs: { review: 0, shortlisted: 0, snoozed: 0, planned: 0, history: 0 }, stale: 0, shortlistedFree: 0, platforms: [], unassigned: 0 },
    hasMore: false, more: "idle", loadMore: async () => {}, failed: false, sortRefused: false, updating: false, reload: async () => {}, refresh: async () => {},
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("leaving To review with Previously overlooked", () => {
  it("lands on Best first, the default, not Scout's ranking", () => {
    writeIdeasFilter("/b", { status: "review", platforms: [], sort: "overlooked" }, "drawer");
    render(createElement(ScoutIdeaList, { base: "/b", workspaceId: "w", brandId: "b", perms: ["brand.read"], agent: null, onOpenPost: () => {}, onRan: () => {} }));
    fireEvent.click(screen.getByRole("radio", { name: /History/ }));
    expect(readIdeasFilter("/b", "drawer")).toMatchObject({ status: "history", sort: "fit" });
  });
});

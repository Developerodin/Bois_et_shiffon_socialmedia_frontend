import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ pages: {} as Record<string, unknown> }));
vi.mock("@/components/workspace/use-ideas-pages", () => ({
  useIdeasFilter: () => [{ status: "review", platforms: [], sort: "best" }, () => {}],
  useIdeasPages: () => m.pages,
}));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ fmt: {}, zones: { brand: "UTC" } }) }));
vi.mock("@/components/agents/drawer/idea-card", () => ({
  IdeaCard: ({ o }: { o: { id: string } }) => createElement("li", { "data-idea-id": o.id }),
  SnoozeMenu: () => null,
}));
vi.mock("@/components/agents/plan-with-agents", () => ({ PlanWithAgents: () => null }));
vi.mock("next/navigation", () => { const router = { push: () => {} }; return { useRouter: () => router }; });

import { ScoutIdeaList } from "@/components/agents/drawer/idea-list";

const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `i${i}`, title: `Idea ${i}` }));
const pages = (over: Record<string, unknown>) => ({
  items: ids(40), hiddenCount: 0, loaded: 40, settling: false, hide: () => {}, unhide: () => {}, total: 151, facets: null,
  hasMore: true, more: "idle", loadMore: async () => {}, failed: false, updating: false, reload: async () => {}, refresh: async () => {},
  ...over,
});
const render = () =>
  renderToStaticMarkup(createElement(ScoutIdeaList, { base: "/b", workspaceId: "w", brandId: "b", perms: ["brand.read"], agent: null, onOpenPost: () => {}, onRan: () => {} }));

describe("Scout's drawer list: the count, Load more and the scroll-loading stop (server render)", () => {
  it("shows the count and keeps the Load more button while more remain", () => {
    m.pages = pages({});
    const html = render();
    expect(html).toContain("Showing 40 of 151");
    expect(html).toContain("Load more");
    expect(html).toMatch(/class="sr-only"> ideas, showing 40 of 151</);
    // The cards and the sentinel wait for the saved Cards / Lines, read after mount: none in a server render.
    expect(html).not.toContain("data-ideas-sentinel");
    expect(html).not.toContain("Scroll loading stops");
  });

  it("hides the count once every match is loaded, with no button", () => {
    m.pages = pages({ items: ids(151), loaded: 151, hasMore: false });
    const html = render();
    expect(html).not.toContain("Showing");
    expect(html).not.toContain("Load more");
  });

  it("says scroll loading stopped at 200, beside the button", () => {
    m.pages = pages({ items: ids(200), loaded: 200, total: 260 });
    const html = render();
    expect(html).toContain("Showing 200 of 260");
    expect(html).toContain("Load more");
    expect(html).toContain("Scroll loading stops at 200 ideas: load more by hand, or narrow the filters.");
  });

  it("has no sentinel, count or button on an empty tab", () => {
    m.pages = pages({ items: [], loaded: 0, total: 0, hasMore: false });
    const html = render();
    expect(html).not.toContain("data-ideas-sentinel");
    expect(html).not.toContain("Showing");
    expect(html).not.toContain("Load more");
  });
});

describe("Scout's drawer toolbar on a phone", () => {
  it("never squeezes the search field: a minimum width beside the controls, its own row under 28rem of the drawer", () => {
    m.pages = pages({});
    const html = render();
    expect(html).toMatch(/<label class="[^"]*basis-44[^"]*@max-md:basis-full[^"]*"><span class="sr-only">Search ideas by title/);
  });
});

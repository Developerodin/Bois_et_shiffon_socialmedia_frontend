import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => { const router = { push: () => {} }; return { useRouter: () => router }; });
import { ScoutOutputs, ScoutOverview } from "@/components/agents/drawer/scout-outputs";
import { FeaturesProvider } from "@/components/shell/features";
import { ideasFacetsUrl } from "@/lib/ideas-filter";

// A server render never shows polled data (useJob holds it back while hydrating), so the reads are answered here from
// `answers`, by URL; any other URL stays loading, as in a server render.
const answers = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/components/workspace/use-job", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/workspace/use-job")>();
  const useJob = (url: string, { pick }: { pick: (d: never) => unknown }) => {
    const d = answers.get(url);
    return { data: d === undefined ? null : pick(d as never), failed: false, slow: false, status: null, reload: async () => {} };
  };
  return { ...real, useJob, useBrandData: (base: string, path: string, pick: (d: never) => unknown) => useJob(`${base}/${path}`, { pick }) };
});
import type { DrawerOutputsProps } from "@/components/agents/drawer/scout-outputs";

const props = { base: "/api/v1/workspaces/w/brands/b", workspaceId: "w", brandId: "b", agent: null, onOpenPost: () => {}, onRan: () => {} };
const render = (el: (p: DrawerOutputsProps) => React.ReactElement, perms: string[], features: string[]) =>
  renderToStaticMarkup(createElement(FeaturesProvider, { features } as never, createElement(el, { ...props, perms })));

describe("Scout's Outputs behind scout-ideas", () => {
  it("shows the lifecycle tabs, search, sort, filters and the list's keys while the first page loads", () => {
    const html = render(ScoutOutputs, ["brand.read", "content.create", "agents.run", "agents.read"], ["scout-ideas"]);
    for (const tab of ["To review", "Shortlisted", "Snoozed", "Planned", "History"]) expect(html).toContain(tab);
    expect(html).toContain("Search ideas");
    expect(html).toContain("Sort: Best first");
    expect(html).toContain("Filters");
    expect(html).toContain("S shortlist");
    expect(html).toContain("Z snooze ·"); // Z opens the card's Snooze menu
    expect(html).not.toContain("snooze to tomorrow");
    expect(html).toContain("Loading ideas");
    expect(html).not.toContain("Dismissed</label>"); // the legacy filter pills are gone
  });

  it("keeps the list as before with the flag off", () => {
    const html = render(ScoutOutputs, ["brand.read", "content.create"], []);
    expect(html).toContain("All");
    expect(html).not.toContain("Search ideas");
  });

  it("reads the Overview's counts from the server's tab counts with the flag on, and from the legacy list with it off", () => {
    const tabs = { review: 2, shortlisted: 1, snoozed: 0, planned: 0, history: 3 };
    answers.set(ideasFacetsUrl(props.base, "review"), { opportunities: [], nextCursor: null, facets: { platforms: [], unassigned: 0, shortlisted: 1, shortlistedFree: 1, ideas: 6, tabs, stale: 4 } });
    answers.set(`${props.base}/opportunities`, { opportunities: [] });
    const on = render(ScoutOverview, ["brand.read"], ["scout-ideas"]);
    expect(on).toContain("Stale (over 30 days)");
    expect(on).not.toContain("Recommended by Scout");
    const off = render(ScoutOverview, ["brand.read"], []);
    expect(off).toContain("Recommended by Scout");
    expect(off).not.toContain("Stale (over 30 days)");
  });
});

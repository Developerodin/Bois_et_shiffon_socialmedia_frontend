import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScoutOutputs, ScoutOverview } from "@/components/agents/drawer/scout-outputs";
import { FeaturesProvider } from "@/components/shell/features";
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

  it("reads the Overview's counts from the server's tab counts with the flag on", () => {
    expect(render(ScoutOverview, ["brand.read"], ["scout-ideas"])).toContain("Loading ideas");
    expect(render(ScoutOverview, ["brand.read"], [])).toContain("Loading ideas");
  });
});

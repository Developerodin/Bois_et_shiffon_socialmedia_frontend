// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PerformanceTabs } from "@/components/performance/performance-tabs";

// The Website view, as a stub that shows the seesSales it was given.
vi.mock("@/components/performance/website-tab", () => ({ WebsiteTab: ({ seesSales }: { seesSales?: boolean }) => createElement("p", null, `website seesSales=${String(seesSales)}`) }));

/** The Performance report (/ads) reuses the Growth reports component: Google Ads | Meta Ads, no Reports | Analytics. */
const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search.value), useRouter: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); search.value = ""; });

const range = { from: "2026-12-01", to: "2026-12-10" };
const stub = () =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    if (url.endsWith("/data-sources")) return json({ sources: [], timeZone: "UTC" });
    if (url.includes("/ads/summary")) return json({ totals: [], previous: [], previousRange: range, byPlatform: [], previousCovered: true });
    if (url.includes("/ads/days")) return json({ currencies: [], synced: {} });
    if (url.includes("/ads/breakdown")) return json({ breakdown: null });
    return json({ campaigns: [], budgets: [], pacing: [], alerts: [], connections: [], providers: [{ provider: "GOOGLE_ADS", configured: true }] });
  }));
const page = (over: object = {}) =>
  createElement(PerformanceTabs, { page: "ads", workspaceId: "w", brandId: "b", brandName: null, tabs: ["google-ads", "ads"], initialRange: range, canManage: false, canSeeConnections: false, canSetBudgets: false, canMakeTasks: false, canWriteArticles: false, ...over });

it("titles the page Performance report, with Google Ads and Meta Ads tabs and no Reports | Analytics switch", async () => {
  stub();
  render(page());
  expect(screen.getByRole("heading", { level: 1, name: "Performance report" })).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Google Ads" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tab", { name: "Meta Ads" }).getAttribute("aria-selected")).toBe("false");
  expect(screen.queryByRole("radio", { name: "Reports" })).toBeNull();
  expect(screen.queryByRole("radio", { name: "Analytics" })).toBeNull();
  expect(screen.getByRole("tabpanel").id).toBe("ads-panel-google-ads");
});

it("opens the tab the link names (?tab=ads is Meta Ads)", () => {
  stub();
  search.value = "tab=ads";
  render(page());
  expect(screen.getByRole("tab", { name: "Meta Ads" }).getAttribute("aria-selected")).toBe("true");
});

it("Growth reports keeps its title and the Reports | Analytics switch", () => {
  stub();
  render(page({ page: "growth", tabs: ["reports", "search"], reports: null }));
  expect(screen.getByRole("heading", { level: 1, name: "Growth reports" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Reports" })).toBeTruthy();
});

it("passes seesSales from its own prop to the Website view, now Sales is no tab", async () => {
  stub();
  search.value = "tab=website";
  render(page({ page: "growth", tabs: ["reports", "website"], reports: null, seesSales: true }));
  expect(await screen.findByText("website seesSales=true")).toBeTruthy();
  cleanup();
  render(page({ page: "growth", tabs: ["reports", "website"], reports: null }));
  expect(await screen.findByText("website seesSales=false")).toBeTruthy();
});

it("the /ads page is a 404 without the ads flag, like other flagged pages, after the brand check", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "app/(shell)/ads/page.tsx"), "utf8");
  expect(src).toContain('requireFeature("ads", w)');
  expect(src.indexOf('requireFeature("ads", w)')).toBeGreaterThan(src.indexOf("!shell.activeBrandId"));
});

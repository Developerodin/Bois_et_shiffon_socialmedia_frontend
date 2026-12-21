// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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

it("an ad tab's preset ends on that account's last synced day, the search tab's on the last day Google has reported", async () => {
  stub();
  const answer = vi.mocked(fetch).getMockImplementation()!;
  const s = (kind: string, syncedThrough: string, over = {}) => ({ id: kind, kind, label: kind, status: "ACTIVE", sync: null, syncedThrough, reportsInZone: null, lastResult: null, ...over });
  const sources = [s("META_ADS", "2026-12-05"), s("GOOGLE_ADS", "2026-12-03"), s("SEARCH_CONSOLE", "2026-12-08", { reportedThrough: "2026-12-06" })];
  vi.mocked(fetch).mockImplementation(async (url, init) => (String(url).endsWith("/data-sources") ? new Response(JSON.stringify({ sources, timeZone: "UTC" }), { headers: { "content-type": "application/json" } }) : String(url).includes("/search/") ? new Promise<Response>(() => {}) : answer(url, init)));
  const asked = (part: string) => vi.mocked(fetch).mock.calls.map((c) => String(c[0])).find((u) => u.includes(part));
  render(page({ initialRange: {} }));
  await waitFor(() => expect(asked("/ads/summary")).toContain("from=2026-11-06&to=2026-12-03&platform=GOOGLE"));
  cleanup();
  vi.mocked(fetch).mockClear();
  search.value = "tab=search";
  render(page({ page: "growth", tabs: ["search"], reports: null, initialRange: {} }));
  await waitFor(() => expect(asked("/search/summary")).toContain("from=2026-11-09&to=2026-12-06"));
});

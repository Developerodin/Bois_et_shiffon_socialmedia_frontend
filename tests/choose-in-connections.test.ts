// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AdsTab } from "@/components/performance/ads-tab";
import { PerformanceTabs } from "@/components/performance/performance-tabs";
import { SearchTab } from "@/components/performance/search-tab";
import { WebsiteTab } from "@/components/performance/website-tab";
import type { DataSourceDto } from "@/shared";

/** Analytics only shows what Connections chose: no picker or Change button on any view, only the link there. */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const range = { from: "2026-12-01", to: "2026-12-10" };
const answer = (website: object, status = 200, googleAds = true) =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const json = (body: unknown, s = 200) => new Response(JSON.stringify(body), { status: s, headers: { "content-type": "application/json" } });
    if (url.includes("/google/analytics")) return json(website, status);
    if (url.includes("/search/summary")) return json({ detail: "x" }, 500);
    if (url.includes("/ads/summary")) return json({ totals: [], previous: [], previousRange: range, byPlatform: [], previousCovered: true });
    if (url.includes("/ads/days")) return json({ currencies: [], synced: {} });
    if (url.includes("/ads/breakdown")) return json({ breakdown: null });
    return json({ campaigns: [], budgets: [], pacing: [], alerts: [], connections: [], providers: [{ provider: "GOOGLE_ADS", configured: googleAds }] });
  }));
const source = (over: Partial<DataSourceDto>): DataSourceDto => ({ id: "s", kind: "META_ADS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: null, reportsInZone: null, ...over });
const common = { workspaceId: "w", brandId: "b", range, onSourceChanged: () => {} };
const website = (canManage: boolean) => createElement(WebsiteTab, { ...common, canManage });
const search = (canManage: boolean, s?: DataSourceDto) => createElement(SearchTab, { ...common, canManage, source: s, canMakeTasks: false, canWriteArticles: false });
const ads = (platform: "META" | "GOOGLE", canManage: boolean, sources: DataSourceDto[] = []) => createElement(AdsTab, { ...common, platform, canManage, sources, canSetBudgets: false });

it.each([
  ["Website", website, "/connections?pick=GOOGLE"],
  ["Search", search, "/connections?pick=GOOGLE"],
  ["Meta Ads", (manage: boolean) => ads("META", manage), "/connections?pick=META_ADS"],
  ["Google Ads", (manage: boolean) => ads("GOOGLE", manage), "/connections?pick=GOOGLE_ADS"],
] as const)("%s with nothing chosen: a link to Connections, or who to ask", async (_, view, href) => {
  answer({ property: null, report: null });
  render(view(true));
  expect((await screen.findByRole("link", { name: "Choose it in Connections" })).getAttribute("href")).toBe(href);
  expect(screen.queryByRole("button", { name: /choose|change|use this/i })).toBeNull();
  cleanup();
  render(view(false));
  expect(await screen.findByText(/Ask a workspace owner to choose it in Connections\./)).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Connections/ })).toBeNull();
});

it("a disconnected login: the figures stay, with the link above them", async () => {
  answer({});
  render(ads("META", true, [source({ disconnected: true })]));
  expect((await screen.findByRole("link", { name: "Choose it in Connections" })).getAttribute("href")).toBe("/connections?pick=META_ADS");
  cleanup();
  render(search(true, source({ kind: "SEARCH_CONSOLE", disconnected: true })));
  expect(screen.getByRole("link", { name: "Choose it in Connections" }).getAttribute("href")).toBe("/connections?pick=GOOGLE");
});

it("Search: a site chosen before and switched off since doesn't stand in for the one in use", async () => {
  const sources = [source({ id: "old", kind: "SEARCH_CONSOLE", status: "OFF", disconnected: true, label: "old.test" }), source({ id: "new", kind: "SEARCH_CONSOLE", label: "new.test" })];
  answer({});
  const other = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (url.endsWith("/data-sources") ? Promise.resolve(new Response(JSON.stringify({ sources, timeZone: "UTC" }), { headers: { "content-type": "application/json" } })) : other(url, init)));
  render(createElement(PerformanceTabs, { page: "growth", workspaceId: "w", brandId: "b", brandName: null, tabs: ["search"], initialRange: range, canManage: true, canSeeConnections: true, canSetBudgets: false, canMakeTasks: false, canWriteArticles: false, reports: null }));
  await screen.findByText(/new\.test/);
  expect(screen.queryByText(/old\.test|was disconnected/)).toBeNull();
});

it("the website's login gone: Google's refusal, and the way to Connections", async () => {
  answer({ detail: "Google Analytics access expired. Reconnect it in Connections." }, 409);
  render(website(true));
  await screen.findByText(/access expired/);
  expect(screen.getByRole("link", { name: "Connections" }).getAttribute("href")).toBe("/connections?pick=GOOGLE");
});

it("Google Ads switched off for the app: says so instead of a link that leads nowhere", async () => {
  answer({}, 200, false);
  render(ads("GOOGLE", true));
  await screen.findByText("Google Ads isn't available yet");
  expect(screen.queryByRole("link", { name: /Connections/ })).toBeNull();
});

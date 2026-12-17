// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const at = { path: "/performance", query: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { AiTab } from "@/components/performance/ai-tab";
import { AuditBoard } from "@/components/performance/audit-board";
import { PerformanceTabs } from "@/components/performance/performance-tabs";
import { ReportSkeleton } from "@/components/performance/performance-skeletons";
import { UrlHistory } from "@/components/performance/url-history";
import { Entrance } from "@/components/data/entrance";
import { FeaturesProvider } from "@/components/shell/features";
import { AnalyticsView } from "@/components/social/analytics/analytics-view";
import { SocialLanding } from "@/components/social/social-landing";
import type { ReportView } from "@/lib/report-views";
import { adsViewsFor, viewsFor } from "@/lib/report-views";
import ShellLoading from "@/app/(shell)/loading";
import AdsLoading from "@/app/(shell)/ads/loading";
import PerformanceLoading from "@/app/(shell)/performance/loading";
import UrlLoading from "@/app/(shell)/performance/url/loading";
import SocialLoading from "@/app/(shell)/social/loading";
import AnalyticsLoading from "@/app/(shell)/social/analytics/loading";

const pending = () => new Promise<never>(() => {});
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const on = (el: ReactElement) => <FeaturesProvider features={["data", "ads", "sales", "blog"]}>{el}</FeaturesProvider>;
/** Markup without React's own ids (the brand marks' gradients), which count up with each render. */
const plain = (html: string) => html.replace(/[_\u00ab]r_?\w+?[_\u00bb]/g, "id");
const areas = () => [...document.querySelectorAll('[role="status"][aria-busy="true"]')].filter((el) => !el.parentElement!.closest('[aria-hidden="true"]'));
const drawn = () => areas().map((el) => plain(el.innerHTML));
const said = () => areas().map((el) => el.querySelector(":scope > .sr-only")?.textContent);
const once = (el: ReactElement) => {
  const view = render(on(el));
  const result = { html: plain(view.container.innerHTML), drawn: drawn(), said: said() };
  view.unmount();
  return result;
};

const range = { from: "2026-12-01", to: "2026-12-10" };
const tabs = (page: "growth" | "ads") => (
  <PerformanceTabs page={page} workspaceId="w" brandId="b" brandName={null} tabs={page === "ads" ? adsViewsFor({ ads: true }) : viewsFor({ data: true, sales: true })} initialRange={range} canManage={false} canSeeConnections canMakeTasks={false} canWriteArticles={false} seesSales reports={<AuditBoard bare workspaceId="w" brandId="b" canReadAgents={false} />} />
);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(pending));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("one skeleton from the click to the view's own load", () => {
  const VIEWS: [string, "growth" | "ads", ReportView, string][] = [
    ["/performance", "growth", "reports", "Loading reports"],
    ["/performance", "growth", "website", "Loading website numbers"],
    ["/performance", "growth", "search", "Loading search numbers"],
    ["/performance", "growth", "ai", "Loading AI results"],
    ["/performance", "growth", "instagram", "Loading numbers"],
    ["/performance", "growth", "facebook", "Loading numbers"],
    ["/ads", "ads", "google-ads", "Loading ad results"],
    ["/ads", "ads", "ads", "Loading ad results"],
  ];
  it.each(VIEWS)("%s %s %s", async (path, page, view, label) => {
    at.path = path;
    at.query = `tab=${view}`;
    const shell = once(<ShellLoading />);
    expect(once(page === "ads" ? <AdsLoading /> : <PerformanceLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual([label]);
    // The page while its data sources load.
    expect(once(tabs(page)).drawn).toEqual(shell.drawn);
    // The sources are in: the view's own load. Search's line above is known by then, so its skeleton starts at the figures.
    if (["reports", "instagram", "facebook", "search"].includes(view)) return;
    const kind = { website: "GA", ai: "SEARCH_CONSOLE", "google-ads": "GOOGLE_ADS", ads: "META_ADS" }[view as "ai"];
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.endsWith("/data-sources") ? Promise.resolve(json({ sources: [{ id: "s", kind, status: "ACTIVE", label: "x" }], timeZone: "UTC" })) : pending())));
    render(on(tabs(page)));
    await waitFor(() => expect(screen.getByRole("group", { name: "Date range" })).toBeTruthy());
    expect(drawn()).toEqual(shell.drawn);
  });

  it("/performance/url", () => {
    at.path = "/performance/url";
    const shell = once(<ShellLoading />);
    expect(once(<UrlLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual(["Loading the page's history"]);
    expect(once(<UrlHistory workspaceId="w" brandId="b" url="https://x.fr/a" canOpenTasks={false} />).drawn).toEqual(shell.drawn);
  });

  it("/social, open and collapsed", async () => {
    at.path = "/social";
    at.query = "";
    for (const collapsed of ["0", "1"]) {
      localStorage.setItem("agent-strip.collapsed.v1", collapsed);
      const shell = once(<ShellLoading />);
      expect(once(<SocialLoading />).html).toBe(shell.html);
      expect(shell.said).toEqual(["Loading the figures", "Loading the content workflow", "Loading channels", "Loading Facebook Page numbers", "Loading Instagram numbers"]);
      const landing = once(<SocialLanding workspaceId="w" brandId="b" canSeeConnections canManageConnections blogOn canSeeAnalytics perms={["agents.read", "agents.run"]} />);
      expect(landing.drawn).toEqual(shell.drawn);
    }
  });

  it.each(["instagram", "facebook", "pinterest", "threads", "linkedin"])("/social/analytics on %s", (account) => {
    at.path = "/social/analytics";
    at.query = `account=${account}`;
    const shell = once(<ShellLoading />);
    expect(once(<AnalyticsLoading />).html).toBe(shell.html);
    expect(shell.said).toEqual([account === "linkedin" ? "Loading planned posts" : "Loading numbers"]);
    const view = once(<AnalyticsView base="/b" workspaceId="w" brandId="b" canSeeConnections account={account} days={28} />);
    if (account !== "linkedin") expect(view.drawn).toEqual(shell.drawn);
    expect(view.said).toEqual(shell.said);
  });
});

describe("data already on screen stays", () => {
  const f = (clicks: number) => ({ clicks, impressions: 500, ctr: 0.02 });
  const report = { ...range, totals: f(4321), previous: null, allClicks: 9999, days: [{ day: "2026-12-01", ...f(4321) }], pages: [], countries: [], devices: [], places: [{ name: "web", ...f(4321) }] };
  const tab = (from: string) => <AiTab workspaceId="w" brandId="b" range={{ ...range, from }} canManage={false} />;

  it("through a refetch on focus and a new range, which dims it", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-12T12:00:00Z") });
    const asked = vi.fn((): Promise<Response> => Promise.resolve(json({ hasSite: true, report })));
    vi.stubGlobal("fetch", asked);
    const { container, rerender } = render(tab("2026-12-01"));
    expect(said()).toEqual(["Loading AI results"]);
    await screen.findByText("Pages shown in AI results", { selector: "h2" });
    const shown = container.firstElementChild!;
    expect(shown.className).toContain("skeleton-reveal");

    asked.mockImplementation(pending);
    vi.setSystemTime(new Date("2026-12-12T13:00:00Z"));
    act(() => void fireEvent.focus(window));
    expect(asked).toHaveBeenCalledTimes(2);
    expect(areas()).toEqual([]);
    expect(container.firstElementChild).toBe(shown);
    expect(shown.className).not.toContain("opacity-50");

    rerender(tab("2026-12-05"));
    expect(asked).toHaveBeenCalledTimes(3);
    expect(areas()).toEqual([]);
    expect(container.firstElementChild).toBe(shown);
    expect(shown.getAttribute("aria-busy")).toBe("true");
    expect(shown.className).toContain("opacity-50");
  });

  it("and a channel read before shows at once, with no skeleton and no second request", async () => {
    const account = { name: "@shop", followers: 12, posts: 3 };
    const asked = vi.fn((url: string) => (url.includes("/insights/channel?") ? Promise.resolve(json({ state: "ok", account, totals: { views: 5 }, daily: [], days: 28, ...range, readAt: "2026-12-11T10:00:00Z", partial: false, posts: null, countries: null })) : pending()));
    vi.stubGlobal("fetch", asked);
    const reads = () => asked.mock.calls.filter(([u]) => u.includes("channel=threads")).length;
    const open = (account: string) => <AnalyticsView base="/kept" workspaceId="w" brandId="b" canSeeConnections={false} account={account} days={28} />;
    const first = render(open("threads"));
    await waitFor(() => expect(areas()).toEqual([]));
    const n = reads();
    first.unmount();
    render(open("threads"));
    expect(areas()).toEqual([]);
    expect(document.querySelector(".skeleton-reveal")).toBeNull();
    expect(reads()).toBe(n);
  });
});

it("a skeleton's cards never take part in the report's arrival", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  const { container } = render(<Entrance><ReportSkeleton view="search" /><section data-card="" id="data" /></Entrance>);
  expect(container.querySelectorAll('[role="status"] [data-card]').length).toBeGreaterThan(0);
  expect([...container.querySelectorAll("[data-enter]")].map((el) => el.id)).toEqual(["data"]);
});

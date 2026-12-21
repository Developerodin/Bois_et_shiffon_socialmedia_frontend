// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const at = { query: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => "/performance",
  useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { DateRangeFilter, rangeLabel } from "@/components/data/date-range";
import { PerformanceTabs } from "@/components/performance/performance-tabs";
import { UrlHistory } from "@/components/performance/url-history";
import { heldPresets, heldRange, presetRange, type DateRange } from "@/lib/data-api";
import type { ReportView } from "@/lib/report-views";

const END = "2026-12-18";
const AI_FIRST = "2026-05-18";
const YEAR = presetRange(365, END);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const choices = () => within(screen.getByRole("group", { name: "Date range" })).getAllByRole("radio").map((r) => (r as HTMLInputElement).closest("label")!.textContent);
const chosen = () => (within(screen.getByRole("group", { name: "Date range" })).getAllByRole("radio").find((r) => (r as HTMLInputElement).checked) as HTMLInputElement).closest("label")!.textContent;

describe("what a source holds", () => {
  it("keeps the presets whose every day is held, 7 days always, and all of them while the first day isn't known", () => {
    expect(heldPresets(AI_FIRST, END)).toEqual([7, 28, 90]);
    expect(heldPresets(presetRange(90, END).from, END)).toEqual([7, 28, 90]);
    expect(heldPresets("2026-09-21", END)).toEqual([7, 28]);
    expect(heldPresets("2026-12-16", END)).toEqual([7]);
    expect(heldPresets("2025-03-27", END)).toEqual([7, 28, 90, 365]);
    for (const none of [null, undefined]) expect(heldPresets(none, END)).toEqual([7, 28, 90, 365]);
  });

  it("starts a longer range on the first day and ends it on the last day read", () => {
    expect(heldRange(YEAR, AI_FIRST, END)).toEqual({ from: AI_FIRST, to: END });
    expect(heldRange({ from: "2025-12-21", to: "2026-12-20" }, AI_FIRST, END)).toEqual({ from: AI_FIRST, to: END });
    expect(heldRange({ from: "2026-04-01", to: "2026-06-30" }, AI_FIRST, END)).toEqual({ from: AI_FIRST, to: "2026-06-30" });
  });

  it("leaves a range it holds, one it holds nothing of, and any range while the first day isn't known", () => {
    for (const r of [presetRange(28, END), { from: "2026-03-01", to: "2026-03-31" }, { from: "2026-12-19", to: "2026-12-20" }]) expect(heldRange(r, AI_FIRST, END)).toEqual(r);
    expect(heldRange(YEAR, null, END)).toEqual(YEAR);
  });

  it("ends a preset from a view with later days on this one's last day, also before the first day is known", () => {
    const link = { from: "2025-12-21", to: "2026-12-20" };
    for (const first of ["2025-08-01", null]) expect(heldRange(link, first, END)).toEqual(YEAR);
    expect(heldRange({ from: "2026-12-01", to: "2026-12-20" }, AI_FIRST, END)).toEqual({ from: "2026-12-01", to: END });
  });

  it("falls to 7 days when it holds nothing yet: its first day is after the last one read", () => {
    expect(heldRange(presetRange(28, END), "2026-12-19", END)).toEqual(presetRange(7, END));
  });

  it("falls to 7 days when it holds less than that", () => {
    expect(heldRange(presetRange(28, END), "2026-12-16", END)).toEqual(presetRange(7, END));
    expect(heldRange(presetRange(7, END), "2026-12-16", END)).toEqual(presetRange(7, END));
  });
});

describe("DateRangeFilter with a first day", () => {
  afterEach(cleanup);
  const show = (range: DateRange, first?: string | null) => {
    const onChange = vi.fn();
    render(<DateRangeFilter range={range} end={END} first={first} onChange={onChange} />);
    return onChange;
  };

  it("offers everything held in place of the longer presets, and picks it", () => {
    const onChange = show(presetRange(28, END), AI_FIRST);
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "Since 18 May 2026", "Custom"]);
    fireEvent.click(screen.getByLabelText("Since 18 May 2026"));
    expect(onChange).toHaveBeenCalledWith({ from: AI_FIRST, to: END });
  });

  it("highlights it for exactly those days", () => {
    show({ from: AI_FIRST, to: END }, AI_FIRST);
    expect(chosen()).toBe("Since 18 May 2026");
  });

  it("doesn't offer the same days twice, nor fewer than 7", () => {
    show(presetRange(28, END), presetRange(28, END).from);
    expect(choices()).toEqual(["7 days", "28 days", "Custom"]);
    expect(chosen()).toBe("28 days");
    cleanup();
    show(presetRange(7, END), "2026-12-16");
    expect(choices()).toEqual(["7 days", "Custom"]);
  });

  it("keeps today's choices without a first day, or with all 12 months held", () => {
    const all = ["7 days", "28 days", "90 days", "12 months", "Custom"];
    show(YEAR);
    expect(choices()).toEqual(all);
    cleanup();
    show(YEAR, "2025-03-27");
    expect(choices()).toEqual(all);
    expect(chosen()).toBe("12 months");
  });

  it("the calendar starts on the first day and says so for an earlier one typed in", () => {
    const onChange = show(presetRange(28, END), AI_FIRST);
    fireEvent.click(screen.getByLabelText("Custom"));
    expect(screen.getByLabelText("From")).toHaveProperty("min", AI_FIRST);
    expect(screen.getByLabelText("To")).toHaveProperty("max", END);
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "" } });
    expect(screen.getByLabelText("To")).toHaveProperty("min", AI_FIRST);
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-05-01" } });
    expect(screen.getByRole("status").textContent).toMatch(/^The first day can be .*May.* at the earliest\.$/);
    expect(screen.getByRole("button", { name: "Apply" })).toHaveProperty("disabled", true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Custom takes every day held at once, more than a year of them", () => {
    const onChange = show(presetRange(28, END), "2025-03-27");
    fireEvent.click(screen.getByLabelText("Custom"));
    expect(screen.getByLabelText("From")).toHaveProperty("min", "2025-03-27");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2025-03-27" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onChange).toHaveBeenCalledWith({ from: "2025-03-27", to: END });
  });

  it("Custom pressed again opens its dates to change them, and doesn't undo what is being typed", () => {
    const onChange = show({ from: "2026-10-01", to: "2026-10-20" }, AI_FIRST);
    expect(screen.queryByLabelText("From")).toBeNull();
    fireEvent.click(screen.getByLabelText("Custom"));
    expect(screen.getByLabelText("From")).toHaveProperty("value", "2026-10-01");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-05" } });
    fireEvent.click(screen.getByLabelText("Custom"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ from: "2026-10-05", to: "2026-10-20" });
  });

  it("keeps keyboard focus on the choice when 12 months becomes everything held", () => {
    const filter = (range: DateRange, first?: string) => <DateRangeFilter range={range} end={END} first={first} onChange={() => {}} />;
    const { rerender } = render(filter(YEAR));
    screen.getByLabelText("12 months").focus();
    rerender(filter({ from: AI_FIRST, to: END }, AI_FIRST));
    expect(document.activeElement).toBe(screen.getByLabelText("Since 18 May 2026"));
  });

  it("keeps the chosen one in view on a phone, also when a label beside it gets longer", () => {
    let left = 300;
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const [l, w] = this.tagName === "LABEL" ? [left, 80] : [0, 340];
      return { left: l, right: l + w, width: w, top: 0, bottom: 0, height: 0, x: l, y: 0, toJSON() {} };
    });
    const days = { from: "2026-11-01", to: "2026-11-20" };
    const { rerender } = render(<DateRangeFilter range={days} end={END} onChange={() => {}} />);
    const row = screen.getByRole("group", { name: "Date range" });
    expect(row.scrollLeft).toBe(170);
    row.scrollLeft = 0;
    left = 320;
    rerender(<DateRangeFilter range={days} end={END} first={AI_FIRST} onChange={() => {}} />);
    expect(row.scrollLeft).toBe(190);
    rect.mockRestore();
  });
});

describe("the pages", () => {
  let asked: string[];
  let summary: (from: string, to: string) => Response | Promise<Response>;
  let synced: unknown;
  let siteFirst: string | null;
  let lastDay: string;
  beforeEach(() => {
    lastDay = END;
    window.history.replaceState(null, "", "/performance");
    asked = [];
    siteFirst = "2025-03-27";
    synced = {};
    summary = () => json({}, 500);
    vi.useFakeTimers({ now: new Date("2026-12-21T10:00:00Z"), toFake: ["Date"] });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const source = (kind: string) => ({ id: kind, kind, label: null, status: "ACTIVE", sync: null, syncedThrough: lastDay, reportsInZone: null, lastResult: null, ...(kind === "SHOPIFY_ORDERS" && { history: { allOrders: false, visibleSince: "2026-10-22T09:00:00.000Z", through: null, loading: false } }) });
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      const url = new URL(path, "http://x");
      const [from, to] = [url.searchParams.get("from")!, url.searchParams.get("to")!];
      if (from) asked.push(`${url.pathname.split("/").slice(-2).join("/")} ${from} ${to}`);
      if (path.includes("/data-sources")) return json({ sources: ["SEARCH_CONSOLE", "META_ADS", "GOOGLE_ADS", "SHOPIFY_ORDERS"].map(source), timeZone: "UTC" });
      if (path.includes("/search/summary")) return summary(from, to);
      if (path.includes("/search/pages")) return json({ pages: [], nextCursor: null });
      if (path.includes("/search/queries")) return json({ queries: [], nextCursor: null, coverage: { clicks: null }, since: null });
      if (path.includes("/declines")) return json({ alerts: [] });
      if (path.includes("/search/ai")) return json({ hasSite: true, report: null });
      if (path.includes("/google/analytics")) {
        const none = { users: 0, newUsers: 0, sessions: 0, engagementRate: null, purchases: null, revenue: null };
        return json({ property: { name: null }, report: { currency: "EUR", timeZone: "UTC", range: { from, to }, previousRange: { from, to }, firstDay: siteFirst, totals: none, previous: none, days: [], channels: [], pages: [], countries: [], devices: [], steps: null, readAt: "2026-12-21T10:00:00Z" } });
      }
      if (path.includes("/ads/days")) return json({ currencies: [], synced });
      if (path.includes("/ads/summary")) return json({ totals: [], previous: [], previousRange: { from, to }, previousCovered: false });
      if (path.includes("/ads/campaigns")) return json({ campaigns: [] });
      return json({}, 500);
    }));
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  const search = (dataFrom: string | null) => (from: string, to: string) => {
    const m = { clicks: 1, impressions: 1, ctr: 1, position: 1 };
    return json({ range: { from, to }, previousRange: { from, to }, days: [{ day: to, ...m }], totals: m, previous: m, previousCovered: false, dataFrom, historyRead: false });
  };
  const open = (tab: ReportView, range: Partial<DateRange> = {}) => {
    at.query = `tab=${tab}`;
    const tabs: ReportView[] = tab.includes("ads") ? ["google-ads", "ads"] : ["reports", "website", "search", "ai", "sales"];
    const page = () => <PerformanceTabs page={tab.includes("ads") ? "ads" : "growth"} workspaceId="w" brandId="b" brandName={null} tabs={tabs} initialRange={range} canManage={false} canSeeConnections={false} canMakeTasks={false} canWriteArticles={false} />;
    const { rerender } = render(page());
    return (next: ReportView) => { at.query = `tab=${next}`; rerender(page()); };
  };
  const filter = () => screen.findByRole("group", { name: "Date range" });

  it("an old 12-month link on AI shows 90 days while it holds less than a year: choice, label and numbers", async () => {
    open("ai", { from: "2025-12-21", to: "2026-12-20" });
    await filter();
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "Custom"]);
    expect(chosen()).toBe("90 days");
    const days = presetRange(90, END);
    expect(document.body.textContent).toContain(rangeLabel(days));
    expect(asked.filter((a) => a.startsWith("search/ai"))).toEqual([`search/ai ${days.from} ${END}`]);
  });

  it("AI offers 12 months from the day it holds them all", async () => {
    for (const [day, held] of [["2027-05-16", false], ["2027-05-17", true]] as const) {
      lastDay = day;
      vi.setSystemTime(new Date("2027-05-20T10:00:00Z"));
      open("ai", presetRange(365, day));
      await filter();
      expect(choices()).toEqual(["7 days", "28 days", "90 days", ...(held ? ["12 months"] : []), "Custom"]);
      expect(chosen()).toBe(held ? "12 months" : "90 days");
      cleanup();
    }
  });

  it("everything AI holds, picked in Custom, stays those days, also after a reload", async () => {
    open("ai");
    await filter();
    await custom(AI_FIRST);
    expect(chosen()).toBe("Custom");
    expect(asked).toContain(`search/ai ${AI_FIRST} ${END}`);
    const q = new URLSearchParams(window.location.search);
    cleanup();
    open("ai", { from: q.get("from")!, to: q.get("to")! });
    await filter();
    expect(chosen()).toBe("Custom");
    expect(document.body.textContent).toContain(rangeLabel({ from: AI_FIRST, to: END }));
  });

  it("12 months picked on Website is still picked after a look at AI", async () => {
    const go = open("website");
    await filter();
    fireEvent.click(screen.getByLabelText("12 months"));
    go("ai");
    expect(chosen()).toBe("90 days");
    go("website");
    expect(chosen()).toBe("12 months");
  });

  it("everything held, picked on Search, is 12 months where that is held, also after a reload", async () => {
    summary = search("2026-08-27");
    const go = open("search");
    fireEvent.click(await screen.findByLabelText("Since 27 Aug 2026"));
    go("website");
    expect(chosen()).toBe("12 months");
    go("search");
    expect(chosen()).toBe("Since 27 Aug 2026");
    const q = new URLSearchParams(window.location.search);
    cleanup();
    open("search", { from: q.get("from")!, to: q.get("to")! });
    await waitFor(() => expect(chosen()).toBe("Since 27 Aug 2026"));
  });

  it("everything held stays picked when older days arrive and the last day moves", async () => {
    let first = "2026-08-27";
    summary = (from, to) => search(first)(from, to);
    const go = open("search");
    fireEvent.click(await screen.findByLabelText("Since 27 Aug 2026"));
    go("ai");
    first = "2026-06-01";
    lastDay = "2026-12-19";
    window.dispatchEvent(new Event("focus"));
    vi.setSystemTime(new Date("2026-12-21T10:05:00Z"));
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(document.body.textContent).toContain(rangeLabel(presetRange(90, lastDay))));
    go("search");
    await waitFor(() => expect(chosen()).toBe("Since 1 Jun 2026"));
  });

  const custom = async (from: string, to = END) => {
    fireEvent.click(screen.getByLabelText("Custom"));
    fireEvent.change(screen.getByLabelText("To"), { target: { value: to } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: from } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  };

  it("custom days that start on the first day stay those days", async () => {
    const go = open("ai");
    await filter();
    await custom(AI_FIRST, "2026-06-30");
    go("website");
    expect(chosen()).toBe("Custom");
    expect(document.body.textContent).toContain(rangeLabel({ from: AI_FIRST, to: "2026-06-30" }));
  });

  it("21 months of Website in Custom are asked for in one go, and stay after another tab and a reload", async () => {
    const days = { from: "2025-03-27", to: "2026-12-20" };
    const go = open("website");
    await filter();
    await custom(days.from, days.to);
    const holds = async () => {
      expect(chosen()).toBe("Custom");
      expect(document.body.textContent).toContain(rangeLabel(days));
      await waitFor(() => expect(asked).toContain(`google/analytics ${days.from} ${days.to}`));
    };
    await holds();
    go("ai");
    expect(document.body.textContent).toContain(rangeLabel({ from: AI_FIRST, to: END }));
    go("website");
    await holds();
    const q = new URLSearchParams(window.location.search);
    cleanup();
    asked = [];
    open("website", { from: q.get("from")!, to: q.get("to")! });
    await filter();
    await holds();
  });

  it("so do 366 of them, or fewer than 7, where everything held isn't a choice of its own", async () => {
    let first = presetRange(366, END).from;
    summary = (from, to) => search(first)(from, to);
    open("search");
    await screen.findByText(/per day$/);
    await custom(first);
    expect(document.body.textContent).toContain(rangeLabel({ from: first, to: END }));
    cleanup();
    first = "2026-12-16";
    open("search");
    await waitFor(() => expect(choices()).toEqual(["7 days", "Custom"]));
    await custom(first);
    expect(chosen()).toBe("Custom");
    expect(document.body.textContent).toContain(rangeLabel({ from: first, to: END }));
  });

  it("Search's first day doesn't shorten Website", async () => {
    siteFirst = null; // Website's own never comes to correct it
    summary = search("2026-08-27");
    const go = open("search", YEAR);
    await waitFor(() => expect(chosen()).toBe("Since 27 Aug 2026"));
    go("website");
    await screen.findByText("Landing pages", { selector: "h2" });
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "12 months", "Custom"]);
  });

  it("Sales starts on the first day Shopify lets us read", async () => {
    open("sales", presetRange(365, "2026-12-20"));
    await filter();
    expect(choices()).toEqual(["7 days", "28 days", "Since 22 Oct 2026", "Custom"]);
    expect(chosen()).toBe("Since 22 Oct 2026");
  });

  it("Search shortens to the days held once it knows them, and the presets come back as history arrives", async () => {
    let first = "2026-08-27";
    summary = (from, to) => search(first)(from, to);
    const go = open("search", YEAR);
    await waitFor(() => expect(chosen()).toBe("Since 27 Aug 2026"));
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "Since 27 Aug 2026", "Custom"]);
    await waitFor(() => expect(asked).toContain(`search/summary 2026-08-27 ${END}`));
    go("website");
    first = "2025-08-01";
    go("search");
    await waitFor(() => expect(chosen()).toBe("12 months"));
    expect(choices()).toContain("12 months");
  });

  it("keeps today's presets when Search's first day can't be read", async () => {
    open("search", YEAR);
    await screen.findByRole("button", { name: /try again|retry/i });
    expect(choices()).toEqual(["7 days", "28 days", "90 days", "12 months", "Custom"]);
    expect(chosen()).toBe("12 months");
  });

  it("the ads tabs each follow their own platform's first day", async () => {
    synced = { META: { from: "2026-06-14", through: END }, GOOGLE: { from: "2026-06-22", through: END } };
    const go = open("ads", YEAR);
    await waitFor(() => expect(chosen()).toBe("Since 14 Jun 2026"));
    go("google-ads");
    await waitFor(() => expect(chosen()).toBe("Since 22 Jun 2026"));
  });

  it("Website shortens for a young property, and not while its first day isn't known", async () => {
    siteFirst = null;
    const go = open("website", presetRange(365, "2026-12-20"));
    await screen.findByText("Landing pages", { selector: "h2" });
    expect(chosen()).toBe("12 months");
    siteFirst = "2026-10-01";
    go("ai");
    go("website");
    await waitFor(() => expect(chosen()).toBe("Since 1 Oct 2026"));
  });

  it("page history follows Search's first day, its opening range included", async () => {
    const m = { clicks: 1, impressions: 1, ctr: 1, position: 1 };
    const ranges: DateRange[] = [];
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      const q = new URL(path, "http://x").searchParams;
      const range = q.get("from") ? { from: q.get("from")!, to: q.get("to")! } : presetRange(28, END);
      ranges.push(range);
      return json({ url: "https://a.test/p", key: "a.test/p", range, search: { totals: m, previous: m, previousRange: range, dataFrom: "2026-12-01", previousCovered: false, days: [], topQueries: [] }, findings: [], tasks: null, articles: [], alerts: [] });
    }));
    render(<UrlHistory workspaceId="w" brandId="b" url="https://a.test/p" canOpenTasks={false} />);
    await filter();
    expect(choices()).toEqual(["7 days", "Since 1 Dec 2026", "Custom"]);
    expect(chosen()).toBe("Since 1 Dec 2026");
    expect(ranges.at(-1)).toEqual({ from: "2026-12-01", to: END });
  });
});

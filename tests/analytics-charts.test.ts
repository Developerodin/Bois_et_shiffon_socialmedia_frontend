// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement as h, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lineRuns } from "@/components/data/day-axis";
import { donutShares, shareColours, ShareDonut, shareText } from "@/components/data/share-donut";
import { StepFunnel } from "@/components/data/step-funnel";
import { averageMoney, bridges, COUNT, moneyFormat, percentFormat, POSITION, TIMES, TrendChart, trendScale, type TrendFigure, type TrendFormat } from "@/components/data/trend-chart";
import { TrendPanel } from "@/components/data/trend-panel";
import { BudgetBar } from "@/components/performance/ad-budgets";
import { adsTrend } from "@/components/performance/ads-days";
import { CurrencyBlock, SalesTab, salesTrend } from "@/components/performance/sales-tab";
import { SearchTab, searchTrend, unreported } from "@/components/performance/search-tab";
import { siteTrend, WebsiteReport } from "@/components/performance/website-tab";
import { channelTrend } from "@/components/social/analytics/analytics-chart-card";
import { ReadPanel } from "@/components/social/analytics/analytics-view";
import { CHANNELS, panelState, type ReadChannel } from "@/lib/analytics-channels";
import { daysOf } from "@/lib/data-api";
import type { AdsDaysCurrency, ChannelAnalyticsDto, DataSourceDto, PacingDto, SalesCurrency, SiteAnalytics } from "@/shared";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia = vi.fn(() => ({ matches: false }) as MediaQueryList);
});
afterEach(cleanup);

const DAYS = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((day) => ({ day }));
const fig = (key: string, values: (number | null)[], more: Partial<TrendFigure> = {}): TrendFigure => ({ key, label: key, values, ...COUNT, ...more });
const paths = (el: ParentNode) => el.querySelectorAll('path[fill="none"]').length;

describe("trend chart", () => {
  it("a rate is dashed across days without one, never across a day that wasn't read, and an amount never is", () => {
    const read = DAYS.map((d) => ({ ...d, read: true }));
    const days = read.map((d, i) => ({ ...d, read: i !== 2 }));
    const rate = fig("cpa", [5, null, 7, 8], { area: false });
    expect(bridges(read, rate)).toEqual([[0, 2]]);
    expect(bridges(days, fig("cpa", [5, null, null, 8], { area: false }))).toEqual([]);
    expect(bridges(read, fig("spend", [5, null, 7, 8], { area: true }))).toEqual([]);
    expect(render(h(TrendChart, { days: read, figure: rate, size: "small" })).container.querySelectorAll("[data-bridge]")).toHaveLength(1);
  });

  it("a missing day is a gap, a zero is drawn, and a lone day is a dot", () => {
    expect(lineRuns([5, null, 7, 8], [false, false, false, false]).map((r) => r.idx)).toEqual([[0], [2, 3]]);
    const gap = render(h(TrendChart, { days: DAYS, figure: fig("a", [5, null, 7, 8]), size: "big" })).container;
    expect(paths(gap)).toBe(1);
    expect(gap.querySelectorAll("circle")).toHaveLength(2); // the lone first day and the last value
    const zero = render(h(TrendChart, { days: DAYS, figure: fig("b", [5, 0, 7, 8]), size: "big" })).container;
    expect(paths(zero)).toBe(1);
    expect(zero.querySelectorAll("circle")).toHaveLength(1);
  });

  it("all zero draws a line at zero; all missing says so", () => {
    expect(trendScale([0, 0], COUNT)).toEqual({ top: 2, bottom: 0, ticks: [0, 1, 2] });
    expect(paths(render(h(TrendChart, { days: DAYS, figure: fig("a", [0, 0, 0, 0]), size: "big" })).container)).toBe(1);
    cleanup();
    render(h(TrendChart, { days: DAYS, figure: fig("a", [null, null, null, null]), size: "big" }));
    expect(screen.getByText("No figures for these days.")).toBeTruthy();
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("the last point of a partial day is lighter", () => {
    const last = (partial: string | null) => { cleanup(); return render(h(TrendChart, { days: [{ day: "2026-12-01", partial }], figure: fig("a", [5]), size: "big" })).container.querySelector("circle")!.getAttribute("fill-opacity"); };
    expect([last("day not over yet"), last(null)]).toEqual(["0.6", "1"]);
  });

  it("the line is lighter beside a partial day, in full ink elsewhere", () => {
    const days = DAYS.map((d, i) => ({ ...d, partial: i === 3 ? "day not over yet" : null }));
    const { container } = render(h(TrendChart, { days, figure: fig("a", [5, 6, 7, 2]), size: "big" }));
    expect([...container.querySelectorAll('path[fill="none"]')].map((p) => p.getAttribute("stroke-opacity"))).toEqual(["1", "0.6"]);
  });

  it("a position's axis runs from 1 at the top down, and its best day is the lowest number", () => {
    const s = trendScale([9.8, 12.1, 14], POSITION);
    expect(s).toEqual({ top: 1, bottom: 15, ticks: [15, 8, 1] });
    const { container } = render(h(TrendChart, { days: DAYS, figure: fig("p", [12, 4, 14, 13], POSITION), size: "big" }));
    const at = (t: string) => Number([...container.querySelectorAll("text")].find((x) => x.textContent === t)!.getAttribute("y"));
    expect(at("1")).toBeLessThan(at("15"));
    expect([...container.querySelectorAll("text")].some((x) => x.textContent === "4.0")).toBe(true);
  });

  it("the arrow keys read a day, a missing one by its reason", () => {
    render(h(TrendChart, { days: [{ day: "2026-12-01" }, { day: "2026-12-02", missing: "Not synced yet" }, { day: "2026-12-03", partial: "1 of 2 accounts" }], figure: fig("a", [5, null, 7]), size: "big" }));
    const chart = screen.getByRole("group");
    const live = () => chart.querySelector("[aria-live]")!.textContent;
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(live()).toContain("7 · 1 of 2 accounts");
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(live()).toContain("Not synced yet");
  });
});

describe("axis labels", () => {
  const inLocale = (locale: string) => vi.spyOn(Number.prototype, "toLocaleString").mockImplementation(function (this: number, _l?: unknown, o?: Intl.NumberFormatOptions) { return new Intl.NumberFormat(locale, o).format(Number(this)); } as never);
  const labels = (f: TrendFormat, values: number[]) => { const s = trendScale(values, f); const top = Math.max(Math.abs(s.top), Math.abs(s.bottom)); return s.ticks.map((v) => f.axis(v, top)); };
  afterEach(() => vi.restoreAllMocks());

  it("name the height they are drawn at, in lakhs too", () => {
    inLocale("en-US");
    expect(labels(COUNT, [2_400_000])).toEqual(["0", "1.25M", "2.5M"]);
    expect(labels(moneyFormat("EUR"), [0.9])).toEqual(["€0.00", "€0.50", "€1.00"]);
    expect(labels(averageMoney("EUR"), [0.22])).toEqual(["€0.00", "€0.125", "€0.25"]);
    expect(labels(percentFormat(2), [0.0022])).toEqual(["0%", "0.125%", "0.25%"]);
    expect(labels(TIMES, [0.2])).toEqual(["0×", "0.1×", "0.2×"]);
    vi.restoreAllMocks();
    inLocale("en-IN");
    expect(labels(moneyFormat("INR"), [240_000])).toEqual(["₹0", "₹1.25L", "₹2.5L"]);
  });

  it("below zero too", () => {
    inLocale("en-US");
    expect(labels(moneyFormat("EUR"), [-2.2, 9])).toEqual(["-€2.50", "€0", "€10"]);
  });
});

describe("a touched small chart", () => {
  const days = DAYS;
  const line = () => document.querySelector("p.truncate")!.textContent;
  const touch = () => {
    cleanup();
    const { container } = render(h("div", null, h("button", null, "elsewhere"), h(TrendChart, { days, figure: fig("a", [5, 6, 7, 8], { total: "26 in all" }), size: "small" })));
    const svg = container.querySelector("svg")!;
    svg.getBoundingClientRect = () => ({ left: 0, width: 260 }) as DOMRect;
    fireEvent.pointerDown(svg, { pointerType: "touch", clientX: 100 });
    expect(line()).not.toBe("26 in all");
    return svg;
  };

  it("keeps the day while it is read, and says its total again after a tap elsewhere or a scroll", () => {
    const svg = touch();
    fireEvent.pointerDown(svg, { pointerType: "touch", clientX: 100 });
    expect(line()).not.toBe("26 in all");
    fireEvent.pointerDown(screen.getByText("elsewhere"));
    expect(line()).toBe("26 in all");
    fireEvent.pointerCancel(touch());
    expect(line()).toBe("26 in all");
  });
});

describe("trend panel", () => {
  const panel = (over: Partial<ComponentProps<typeof TrendPanel>> = {}) =>
    h(TrendPanel, { id: "t", days: DAYS, figures: [fig("Spend", [1, 2, 3, 4]), fig("Clicks", [4, 3, 2, 1]), fig("CPM", [1, 1, 1, 1])], ...over });
  const title = () => screen.getByRole("heading").textContent;

  it("a small chart opens its figure big, a button per figure, and a reload keeps it", () => {
    const first = render(panel());
    expect(title()).toBe("Spend per day");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "CPM" }));
    expect(title()).toBe("CPM per day");
    expect(screen.getByRole("button", { name: "CPM" }).getAttribute("aria-pressed")).toBe("true");
    first.unmount();
    render(panel());
    expect(title()).toBe("CPM per day");
  });

  it("brings the picked figure's button into view, not the first radio group above it (the currency)", () => {
    const left = vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(400);
    const actions = h("fieldset", { "data-currency": true }, h("label", null, h("input", { type: "radio", name: "cur", defaultChecked: true })));
    render(h("div", null, actions, panel()));
    fireEvent.click(screen.getByRole("button", { name: "CPM" }));
    expect(document.querySelector("[data-currency]")!.scrollLeft).toBe(0);
    expect(document.querySelector('input[name="trend-t"]')!.closest("fieldset")!.scrollLeft).toBe(400);
    left.mockRestore();
  });

  it("a remembered figure that is gone falls back to the first; one figure is the big chart alone", () => {
    localStorage.setItem("analytics-figure:t", "Gone");
    render(panel());
    expect(title()).toBe("Spend per day");
    cleanup();
    render(panel({ figures: [fig("Views", [1, 2, 3, 4])] }));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("share donut", () => {
  const rows = [40, 20, 15, 10, 5, 3, 2].map((value, i) => ({ key: `k${i}`, name: `n${i}`, value }));

  it("the largest five, then Other for the rest and for what no row names", () => {
    const { slices } = donutShares(rows, 100);
    expect(slices.map((s) => [s.name, s.value])).toEqual([["n0", 40], ["n1", 20], ["n2", 15], ["n3", 10], ["n4", 5], ["Other", 10]]);
    expect(donutShares(rows.slice(0, 3)).slices).toHaveLength(3);
  });

  it("nothing for a zero total or a single slice", () => {
    const shown = (r: typeof rows, total?: number) => render(h(ShareDonut, { title: "t", what: "visits", rows: r, total })).container.innerHTML;
    expect(shown([])).toBe("");
    expect(shown([{ key: "a", name: "a", value: 0 }, { key: "b", name: "b", value: 0 }], 0)).toBe("");
    expect(shown([rows[0]], 40)).toBe("");
  });

  it("two rows with one name, or one called other, each read their own number; the middle is the page's total", () => {
    const { container } = render(h(ShareDonut, { title: "t", what: "visits", rows: [{ key: "other", name: "other", value: 60 }, { key: "x", name: "x", value: 30 }, { key: "x", name: "x", value: 12 }], total: 100 }));
    // What is shown of it: the total stays there, hidden, while a slice is read.
    const middle = () => [...container.querySelector("span.text-lg")!.childNodes].filter((n) => !(n as Element).classList?.contains("hidden")).map((n) => n.textContent).join("");
    expect(middle()).toBe("100");
    const keys = screen.getAllByRole("listitem");
    fireEvent.pointerEnter(keys[2]);
    expect(middle()).toBe("12");
    fireEvent.pointerEnter(keys[0]);
    expect(middle()).toBe("60");
  });

  it("each slice has its own colour, Other the grey, and the table's bars match", () => {
    const colours = [...render(h(ShareDonut, { title: "t", what: "v", rows: rows.slice(0, 7) })).container.querySelectorAll("li > span:first-child")].map((e) => /--chart-\w+/.exec(e.getAttribute("style")!)![0]);
    expect(colours).toEqual(["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-other"]);
    const r = (value: number) => ({ key: `${value}`, name: `${value}`, value });
    expect(shareColours([r(1), r(9), r(0), r(5)])).toEqual(["var(--chart-3)", "var(--chart-1)", "var(--chart-other)", "var(--chart-2)"]);
  });

  it("a tiny share never reads as nothing", () => {
    expect([shareText(0.54), shareText(0.005), shareText(0.0002)]).toEqual(["54%", "0.5%", "<0.1%"]);
  });
});

describe("step funnel", () => {
  const steps = (counts: number[]) => counts.map((count, i) => ({ key: `${i}`, name: `Step ${i}`, count }));
  const draw = (counts: number[]) => render(h(StepFunnel, { title: "f", steps: steps(counts), unit: "people", first: "of those who looked", empty: "Nobody looked." }));

  it("a later, larger step is written over 100% and never overflows its track", () => {
    const { container } = draw([100, 10, 200]);
    expect(container.textContent).toContain("2000.0% of the step before");
    const widths = [...container.querySelectorAll<HTMLElement>("[style]")].map((e) => e.style.width);
    expect(widths).toEqual(["50%", "5%", "100%"]);
  });

  it("no step counted says so; a first step of zero divides nothing", () => {
    expect(draw([0, 0]).container.textContent).toBe("Nobody looked.");
    cleanup();
    expect(draw([0, 3]).container.textContent).toContain("— of those who looked");
  });
});

describe("budget bar", () => {
  const p: PacingDto = { platform: "META", state: "ok", through: "2026-12-10", spent: "150.00", expected: "32.26", ratio: 4.65, status: "over", currency: "EUR", staleRateFrom: null };
  const draw = (pacing: PacingDto | undefined, amount = 100) => render(h(BudgetBar, { amount, pacing })).container;

  it("over the budget: a full bar, and by how much in words", () => {
    const el = draw(p);
    expect(el.textContent).toContain("150% of the budget spent, €50.00 over it");
    expect(el.querySelector<HTMLElement>("[style*=width]")!.style.width).toBe("100%");
    expect(el.querySelector<HTMLElement>("[style*=left]")!.style.left).toBe("32.26%");
  });

  it("nothing to draw without figures to compare", () => {
    expect(draw({ platform: "META", state: "no_data" } as PacingDto).innerHTML).toBe("");
    expect(draw(undefined).innerHTML).toBe("");
  });
});

/** Opens the By day table and reads its rows' cells. */
const byDay = (container: ParentNode) => {
  const details = container.querySelector("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  return [...container.querySelectorAll("table tbody tr")].map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
};

describe("the By day table", () => {
  it("is newest first, with a dash for a day that isn't known and a 0 for a real one", () => {
    const trend = { days: DAYS.slice(0, 3), figures: [fig("Visits", [3, 0, null])] };
    const rows = byDay(render(h(TrendPanel, { id: "t", ...trend, table: trend })).container);
    expect(rows.map((r) => r[1])).toEqual(["—", "0", "3"]);
  });

  it("search: days under weekly charts, newest first, and dashes for the days Google hasn't reported", async () => {
    const range = { from: "2026-08-13", to: "2026-11-13" };
    const day = (d: string) => { const n = d > "2026-11-11" ? 0 : 10; return { day: d, clicks: n / 5, impressions: n, ctr: n ? 0.2 : null, position: n ? 9 : null }; };
    const m = { clicks: 2, impressions: 10, ctr: 0.2, position: 9 };
    const summary = { days: daysOf(range).map(day), totals: m, previous: m, previousCovered: true, dataFrom: null };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("/summary") ? summary : url.includes("/pages") ? { pages: [], nextCursor: null } : url.includes("/queries") ? { queries: [], nextCursor: null, coverage: { clicks: null }, since: null } : { alerts: [] }), { status: 200, headers: { "content-type": "application/json" } })));
    const source = { id: "s", kind: "SEARCH_CONSOLE", label: "site", status: "ACTIVE", sync: null, syncedThrough: "2026-11-13", lastResult: null } as unknown as DataSourceDto;
    const { container } = render(h(SearchTab, { workspaceId: "w", brandId: "b", range, source, canManage: false, canMakeTasks: false, canWriteArticles: false, onSourceChanged: () => {} }));
    await screen.findByText("Clicks per week");
    const rows = byDay(container);
    expect(rows).toHaveLength(93);
    expect(rows.slice(0, 3).map((r) => r.slice(1))).toEqual([["—", "—", "—", "—"], ["—", "—", "—", "—"], ["2", "10", "20.0%", "9.0"]]);
  });

  it("has rows only while open, and picking a figure doesn't format them again", () => {
    const format = vi.fn((v: number) => `${v}`);
    const table = { days: DAYS, figures: [fig("Visits", [1, 2, 3, 4], { format })] };
    const { container } = render(h(TrendPanel, { id: "t", days: DAYS, figures: [fig("Visits", [1, 2, 3, 4]), fig("Clicks", [1, 1, 1, 1])], table }));
    expect(container.querySelector("table")).toBeNull();
    const details = container.querySelector("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(container.querySelectorAll("table tbody tr")).toHaveLength(4);
    const made = format.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Clicks" }));
    expect(format).toHaveBeenCalledTimes(made);
  });
});

describe("the pages' days", () => {
  const source = (over: Partial<DataSourceDto> = {}) => ({ id: "s", kind: "SHOPIFY_ORDERS", label: "shop", status: "ACTIVE", sync: null, syncedThrough: null, history: null, lastResult: { at: "2026-12-11T04:00:00Z", startedAt: null, okAt: "2026-12-11T04:00:00Z", reason: null, count: 1, error: null }, ...over }) as unknown as DataSourceDto;
  const t = (orders: number, net: string) => ({ orders, gross: net, discounts: "0.00", netSales: net, total: net, refunded: "0.00" });
  const sales = (currency: string): SalesCurrency => ({ currency, totals: t(3, "300.00"), previous: t(0, "0.00"), days: [{ day: "2026-12-09", ...t(3, "300.00") }], netExVat: "250.00", exVatFrom: null, exVatMissing: 0 }) as SalesCurrency;

  it("sales: the days the server isn't sure of are blank; from a server that doesn't say, all of them", async () => {
    const summary = vi.fn<(url: string) => Promise<Response>>();
    vi.stubGlobal("fetch", summary);
    const show = (body: object) => {
      summary.mockImplementation(async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
      return render(h(SalesTab, { workspaceId: "w", brandId: "b", range: { from: "2026-12-08", to: "2026-12-10" }, source: source(), canManage: false, onSourceChanged: () => {} })).container;
    };
    const note = /not all be read yet/;
    const sure = show({ currencies: [sales("EUR")], unread: [] });
    await waitFor(() => expect(sure.textContent).toContain("Orders per day"));
    expect(sure.textContent).not.toMatch(note);
    const some = show({ currencies: [sales("EUR")], unread: ["2026-12-10"] });
    await waitFor(() => expect(some.textContent).toMatch(note));
    const none = show({ currencies: [], unread: [] });
    await waitFor(() => expect(none.textContent).toContain("No orders in these days."));
    const unsure = show({ currencies: [], unread: ["2026-12-09"] });
    await waitFor(() => expect(unsure.textContent).toMatch(/some may be missing/));
    const old = show({ currencies: [sales("EUR")] });
    await waitFor(() => expect(old.textContent).toMatch(note));
    expect(old.textContent).not.toMatch(/was /);
  });

  it("sales: compared with the days before only when the server says the two can be", async () => {
    const show = (comparable: boolean, unread: string[] = []) => {
      vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ currencies: [sales("EUR")], unread, comparable }), { status: 200, headers: { "content-type": "application/json" } }));
      return render(h(SalesTab, { workspaceId: "w", brandId: "b", range: { from: "2026-12-08", to: "2026-12-10" }, source: source(), canManage: false, onSourceChanged: () => {} })).container;
    };
    const covered = show(true, ["2026-12-10"]); // only today
    await waitFor(() => expect(covered.textContent).toContain("was 0"));
    expect(covered.textContent).not.toMatch(/aren't compared/);
    const missing = show(false);
    await waitFor(() => expect(missing.textContent).toMatch(/these days or the days before may not have been read, so they aren't compared/));
    expect(missing.textContent).not.toMatch(/was /);
  });

  it("sales: a day without orders is 0 inside the read days and a gap outside", () => {
    const { figures } = salesTrend(sales("EUR"), { from: "2026-12-08", to: "2026-12-12" }, ["2026-12-11", "2026-12-12"]);
    expect(figures.find((f) => f.key === "orders")!.values).toEqual([0, 3, 0, null, null]);
  });

  it("sales: no orders in days that weren't all read is no figure, never 0", () => {
    const c = { ...sales("EUR"), totals: t(0, "0.00"), previous: t(5, "500.00"), days: [], netExVat: "0.00" } as SalesCurrency;
    const show = (unread: string[], compare: boolean) => render(h(CurrencyBlock, { c, range: { from: "2026-12-08", to: "2026-12-10" }, unread, compare, several: false })).container.textContent;
    const stuck = show(["2026-12-09", "2026-12-10"], false);
    expect(stuck).toContain("Not all read yet");
    expect(stuck).not.toMatch(/in all|Orders0Average|was /);
    const read = show([], true);
    expect(read).toContain("0 in all");
    expect(read).not.toContain("Not all read yet");
  });

  it("sales: two currencies are two blocks, each in its own money and with its own remembered figure", () => {
    const props = { range: { from: "2026-12-08", to: "2026-12-10" }, unread: [], compare: true, several: true };
    render(h("div", null, h(CurrencyBlock, { c: sales("EUR"), ...props }), h(CurrencyBlock, { c: sales("USD"), ...props })));
    const [eur, usd] = ["EUR", "USD"].map((c) => screen.getByRole("region", { name: `Sales in ${c}` }));
    expect(eur.textContent).not.toContain("$");
    expect(usd.textContent).not.toContain("€");
    fireEvent.click(within(usd).getByRole("button", { name: "Refunded" }));
    expect(within(usd).getByText("Refunded per day")).toBeTruthy();
    expect(within(eur).getByText("Orders per day")).toBeTruthy();
  });

  it("search: a day Google sent nothing for is a gap", () => {
    const m = { clicks: 4, impressions: 80, ctr: 0.05, position: 9 };
    const { days, figures } = searchTrend({ days: [{ day: "2026-12-01", ...m }, { day: "2026-12-03", ...m }], totals: m }, { from: "2026-12-01", to: "2026-12-03" }, "2026-12-03");
    expect(days).toHaveLength(3);
    expect(figures.map((f) => f.values[1])).toEqual([null, null, null, null]);
  });

  it("search: the last days without impressions aren't in at Google yet; a quiet day before them, or a quiet range, is a real 0", () => {
    const d = (day: string, impressions: number) => ({ day, clicks: impressions ? 2 : 0, impressions, ctr: impressions ? 2 / impressions : null, position: impressions ? 9 : null });
    const list = [d("2026-12-01", 10), d("2026-12-02", 0), d("2026-12-03", 10), d("2026-12-04", 0), d("2026-12-05", 0)];
    const range = { from: "2026-12-01", to: "2026-12-05" };
    const { days, figures } = searchTrend({ days: list, totals: list[0] }, range, "2026-12-05");
    expect(figures[0].values).toEqual([2, 0, 2, null, null]);
    expect(days[4].missing).toBe("Not reported by Google yet");
    // Read again days later (or a past range): Google has had its time, so they are quiet days.
    const later = searchTrend({ days: list, totals: list[0] }, range, "2026-12-07");
    expect(later.figures[0].values).toEqual([2, 0, 2, 0, null]);
    expect([...unreported(list, "2026-12-08")]).toEqual([]);
    expect([...unreported(list, null)]).toEqual(["2026-12-04", "2026-12-05"]); // a first sync still running
    const quiet = list.map((x) => d(x.day, 0));
    expect(unreported(quiet, "2026-12-05").size).toBe(0);
    expect(searchTrend({ days: quiet, totals: quiet[0] }, range, "2026-12-05").figures[0].values).toEqual([0, 0, 0, 0, 0]);
  });

  describe("past 92 days: Monday weeks", () => {
    // Thu 13 Aug to Fri 13 Nov 2026: 93 days.
    const range = { from: "2026-08-13", to: "2026-11-13" };
    const each = daysOf(range);
    const search = (days: string[], of: (day: string) => [number, number, number]) =>
      searchTrend({ days: days.map((day) => { const [clicks, impressions, position] = of(day); return { day, clicks, impressions, ctr: clicks / impressions, position }; }), totals: { clicks: 0, impressions: 0, ctr: null, position: null } }, range, range.to);

    it("92 days are days, 93 are weeks; counts are summed and rates come from the sums", () => {
      expect(searchTrend({ days: [], totals: { clicks: 0, impressions: 0, ctr: null, position: null } }, { from: "2026-08-14", to: range.to }, range.to).weekly).toBe(false);
      // In the week of 17 Aug, Monday has nearly all the impressions.
      const { weekly, days, figures } = search(each, (day) => (day === "2026-08-17" ? [10, 1000, 2] : [1, 10, 20]));
      expect(weekly).toBe(true);
      expect(days.slice(0, 2).map((d) => [d.day, d.days, d.partial ?? null])).toEqual([["2026-08-10", 4, null], ["2026-08-17", 7, null]]);
      const at = (key: string) => figures.find((f) => f.key === key)!.values[1]!;
      expect([at("clicks"), at("impressions")]).toEqual([16, 1060]);
      expect(at("ctr")).toBeCloseTo(16 / 1060, 8);
      expect(at("position")).toBeCloseTo((2 * 1000 + 20 * 60) / 1060, 8);
    });

    it("a week with days missing is partial, one without any is a gap", () => {
      const { days, figures } = search(each.filter((d) => d !== "2026-08-18" && !(d >= "2026-08-24" && d <= "2026-08-30")), () => [1, 10, 5]);
      expect(days[1].partial).toBe("1 day missing");
      expect(figures[0].values.slice(1, 4)).toEqual([6, null, 7]);
    });

    it("the title, the dates and the cut weeks' ink follow the range; history from its first day needs no line", () => {
      const trend = search(each, () => [1, 10, 5]);
      const { container } = render(h(TrendPanel, { id: "w", ...trend, dates: true, dataFrom: range.from, partialKey: "Lighter" }));
      const year = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      const head = container.querySelector("h3")!.parentElement!.textContent!;
      expect(head).toContain("Clicks per week");
      expect(head).toContain(`${year.format(new Date("2026-08-13"))} – ${year.format(new Date("2026-11-13"))}`);
      expect(head).not.toContain("Data from");
      expect(screen.getByText("Lighter")).toBeTruthy();
      const chart = screen.getByRole("group", { name: /per week/ });
      fireEvent.keyDown(chart, { key: "Home" });
      expect(chart.querySelector("[aria-live]")!.textContent).toMatch(/^Week of .*\(4 days\) · 4\.$/);
    });

    it("sales add up, with the unread days out of them; the website's weeks keep its table in days", () => {
      const { figures, days } = salesTrend({ ...sales("EUR"), days: [{ day: "2026-08-17", ...t(1, "10.50") }, { day: "2026-08-19", ...t(2, "20.25") }] }, range, ["2026-08-20"]);
      expect(figures.find((f) => f.key === "netSales")!.values.slice(0, 3)).toEqual([0, 30.75, 0]);
      expect(days[1].partial).toBe("1 day missing");
      const r = { ...site(true), range, days: each.map((day) => ({ day, sessions: 2, purchases: 1, revenue: 5 })) };
      const weeks = siteTrend(r);
      expect(weeks.figures.map((f) => f.values[1])).toEqual([14, 7, 35]);
      expect(siteTrend(r, false).days).toHaveLength(93);
    });
  });

  it("ads: twelve figures (with the Meta funnel); an unsynced day and a cost per purchase without purchases are gaps, zero spend is 0", () => {
    const f = { currency: "INR", spend: "0.00", purchases: 0, purchaseValue: "0.00", roas: null, costPerPurchase: null, impressions: 0, clicks: 0, ctr: null, cpc: null, cpm: null };
    const c = { currency: "INR", totals: f, days: [{ day: "2026-12-01", state: "full", missing: [], figures: f }, { day: "2026-12-02", state: "unsynced", missing: ["META"], figures: null }] } as unknown as AdsDaysCurrency;
    const { days, figures } = adsTrend(c);
    expect(figures).toHaveLength(12);
    expect(figures.find((x) => x.key === "spend")!.values).toEqual([0, null]);
    expect(figures.find((x) => x.key === "costPerPurchase")!.values).toEqual([null, null]);
    expect(days[1].missing).toBe("Not synced yet");
  });

  it("ads: the server's weeks are drawn as weeks, a cut or partly read one marked", () => {
    const f = { currency: "EUR", spend: "7.00", purchases: 1, purchaseValue: "9.00", roas: 1.3, costPerPurchase: "7.00", impressions: 10, clicks: 1, ctr: 0.1, cpc: "7.00", cpm: "700.00" };
    const at = (day: string, state: string, over = {}) => ({ day, state, missing: [], figures: f, ...over });
    const c = { currency: "EUR", totals: f, days: [at("2026-11-26", "full"), at("2026-11-27", "full"), at("2026-11-30", "full")], weeks: [at("2026-11-23", "full", { days: 4 }), at("2026-11-30", "partial", { days: 7, missing: ["GOOGLE"] })] } as unknown as AdsDaysCurrency;
    const { weekly, days, figures } = adsTrend(c);
    expect(weekly).toBe(true);
    expect(days.map((d) => [d.day, d.days, d.partial])).toEqual([["2026-11-23", 4, null], ["2026-11-30", 7, "Partial: Google Ads not all synced"]]);
    expect(figures[0].values).toEqual([7, 7]);
  });

  it("website: today is partial, and a day after it is a gap although the server sends 0", () => {
    const r = { ...site(true), range: { from: "2026-12-10", to: "2026-12-12" }, days: ["2026-12-10", "2026-12-11", "2026-12-12"].map((day, i) => ({ day, sessions: [25, 4, 0][i], purchases: 0, revenue: 0 })) };
    const { days, figures } = siteTrend(r);
    expect(figures[0].values).toEqual([25, 4, null]);
    expect(days.map((d) => d.partial ?? null)).toEqual([null, "day not over yet", null]);
    expect(days[2].missing).toBe("Not yet");
  });

  it.each(CHANNELS.filter((c): c is ReadChannel => c.kind === "read").map((c) => [c.id, c] as const))("channels: each %s chart says its own figure's total", (_, channel) => {
    // Every figure its own number, so another one's total can't pass for it.
    const totals = Object.fromEntries([...channel.tiles, ...channel.more].map((m, i) => [m.key, 1100 + i]));
    const one = [{ day: "2026-12-01", value: 1 }];
    const data = { channel: channel.id, state: "ok", account: { name: "x", followers: 9, posts: 1 }, days: 7, from: "2026-12-01", to: "2026-12-07", totals, daily: one, dailyEngagements: one, followersDaily: one, countries: null, posts: null, partial: false, readAt: "2026-12-08T10:00:00Z" } as unknown as ChannelAnalyticsDto;
    const { container } = render(h(ReadPanel, { channel, state: panelState(channel, "on", { kind: "ready", data }), wide: null, days: 7, retry: () => {} }));
    const wanted: Record<string, string> = { Reach: "reach", "New followers": "newFollowers", "Media views": "views", Views: "views", Engagements: "engagements", Impressions: "impressions" };
    expect(channel.series.map((s) => s.total)).toEqual(channel.series.map((s) => wanted[s.label]));
    // One figure has no small chart, so its total is only on its tile.
    if (channel.series.length > 1) for (const s of channel.series) expect(container.textContent).toContain(`${totals[wanted[s.label]].toLocaleString()} in the period`);
  });

  it("channels: a day still counted or not sent is a gap", () => {
    const { figures } = channelTrend([{ key: "daily", label: "Views", total: 5, days: [{ day: "2026-12-01", value: 5 }, { day: "2026-12-02", value: null }] }], "2026-12-01", "2026-12-03");
    expect(figures[0].values).toEqual([5, null, null]);
  });

  const site = (seesSales: boolean): SiteAnalytics => {
    const m = seesSales ? { purchases: 2, revenue: 300 } : { purchases: null, revenue: null };
    const all = { users: 40, newUsers: 30, sessions: 50, engagementRate: 0.5, ...m };
    const rows = [{ name: "Direct", sessions: 30, ...m }, { name: "Email", sessions: 20, ...m }];
    return { currency: "EUR", timeZone: "Europe/Paris", range: { from: "2026-12-01", to: "2026-12-02" }, previousRange: { from: "2026-11-29", to: "2026-11-30" }, totals: all, previous: all, days: DAYS.slice(0, 2).map((d) => ({ ...d, sessions: 25, ...m })), channels: rows, pages: rows, countries: rows, devices: rows, steps: seesSales ? [{ step: "view_item", users: 9 }, { step: "purchase", users: 2 }] : null, readAt: "2026-12-11T09:00:00Z" } as SiteAnalytics;
  };

  it("website: without sales rights no purchases, revenue or steps anywhere", () => {
    // Someone who can see sales left Revenue as the chosen figure in this browser.
    localStorage.setItem("analytics-figure:website", "revenue");
    const html = (sees: boolean) => { cleanup(); return render(h(WebsiteReport, { name: null, r: site(sees) })).container.innerHTML; };
    expect(html(false)).not.toMatch(/purchase|revenue|€|NaN|null/i);
    expect(html(false)).toContain("Visits per day");
    expect(html(true)).toMatch(/Revenue per day.*Steps to a purchase/);
  });
});

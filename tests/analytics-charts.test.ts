// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lineRuns } from "@/components/data/day-axis";
import { donutShares, ShareDonut, shareText } from "@/components/data/share-donut";
import { StepFunnel } from "@/components/data/step-funnel";
import { averageMoney, COUNT, moneyFormat, percentFormat, POSITION, TIMES, TrendChart, trendScale, type TrendFigure, type TrendFormat } from "@/components/data/trend-chart";
import { TrendPanel } from "@/components/data/trend-panel";
import { BudgetBar } from "@/components/performance/ad-budgets";
import { adsTrend } from "@/components/performance/ads-days-view";
import { CurrencyBlock, salesDayHeld, salesTrend } from "@/components/performance/sales-tab";
import { searchTrend } from "@/components/performance/search-tab";
import { WebsiteReport } from "@/components/performance/website-tab";
import { channelTrend } from "@/components/social/analytics/analytics-chart-card";
import type { AdsDaysCurrency, DataSourceDto, PacingDto, SalesCurrency, SiteAnalytics } from "@/shared";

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
    h(TrendPanel, { id: "t", days: DAYS, figures: [fig("Spend", [1, 2, 3, 4]), fig("Clicks", [4, 3, 2, 1]), fig("CPM", [1, 1, 1, 1])], main: ["Spend", "Clicks"], ...over });
  const title = () => screen.getByRole("heading").textContent;

  it("a small chart opens its figure big, the buttons then offer it, and a reload keeps it", () => {
    const first = render(panel());
    expect(title()).toBe("Spend per day");
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "CPM" }));
    expect(title()).toBe("CPM per day");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "CPM" }).getAttribute("aria-pressed")).toBe("true");
    first.unmount();
    render(panel());
    expect(title()).toBe("CPM per day");
  });

  it("brings the picked figure's button into view, not the first radio group above it (the currency)", () => {
    const left = vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(400);
    const actions = h("fieldset", { "data-currency": true }, h("label", null, h("input", { type: "radio", name: "cur", defaultChecked: true })));
    render(panel({ actions }));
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
    render(panel({ figures: [fig("Views", [1, 2, 3, 4])], main: undefined }));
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
    const middle = () => container.querySelector("span.text-lg")!.textContent;
    expect(middle()).toBe("100");
    const keys = screen.getAllByRole("listitem");
    fireEvent.focus(keys[2]);
    expect(middle()).toBe("12");
    fireEvent.focus(keys[0]);
    expect(middle()).toBe("60");
  });

  it("the shades run from ink to light over however many slices there are", () => {
    const inks = (n: number) => { cleanup(); return [...render(h(ShareDonut, { title: "t", what: "v", rows: rows.slice(0, n) })).container.querySelectorAll("li > span:first-child")].map((e) => Number(/(\d+)%/.exec(e.getAttribute("style")!)![1])); };
    expect(inks(3)).toEqual([0, 50, 100]);
    expect(inks(7)).toEqual([0, 20, 40, 60, 80, 100]);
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

describe("the pages' days", () => {
  const source = (over: Partial<DataSourceDto> = {}) => ({ id: "s", kind: "SHOPIFY_ORDERS", label: "shop", status: "ACTIVE", sync: null, syncedThrough: null, history: null, lastResult: { at: "2026-12-11T04:00:00Z", startedAt: null, okAt: "2026-12-11T04:00:00Z", reason: null, count: 1, error: null }, ...over }) as unknown as DataSourceDto;
  const held = (day: string, over: Partial<DataSourceDto> = {}) => salesDayHeld(day, source(over), "Europe/Paris");
  const history = (over: object) => ({ allOrders: true, visibleSince: null, through: null, loading: false, ...over }) as DataSourceDto["history"];

  it("sales: sure of the 60 days up to the last sync, unsure past them", () => {
    expect([held("2026-12-12"), held("2026-12-11"), held("2026-12-10"), held("2026-10-13"), held("2026-10-12")]).toEqual(["no", "part", "full", "full", "no"]);
    expect(held("2026-12-10", { lastResult: null })).toBe("no");
  });

  it("sales: the history counts as far as it has been read", () => {
    const loading = { syncedThrough: "2025-06-01", history: history({ loading: true, through: "2025-06-01" }) };
    expect([held("2025-05-01", loading), held("2025-08-01", loading)]).toEqual(["full", "no"]);
    const done = { syncedThrough: "2026-10-12", history: history({}) };
    expect([held("2025-08-01", done), held("2024-12-12", done), held("2024-12-10", done)]).toEqual(["full", "full", "no"]);
    expect(held("2026-08-01", { history: history({ allOrders: false, visibleSince: "2026-10-12T00:00:00Z" }) })).toBe("no");
  });

  const t = (orders: number, net: string) => ({ orders, gross: net, discounts: "0.00", netSales: net, total: net, refunded: "0.00" });
  const sales = (currency: string): SalesCurrency => ({ currency, totals: t(3, "300.00"), previous: t(0, "0.00"), days: [{ day: "2026-12-09", ...t(3, "300.00") }], netExVat: "250.00", exVatFrom: null, exVatMissing: 0 }) as SalesCurrency;

  it("sales: a day without orders is 0 inside the read days and a gap outside", () => {
    const { figures } = salesTrend(sales("EUR"), { from: "2026-12-08", to: "2026-12-12" }, (d) => held(d));
    expect(figures.find((f) => f.key === "orders")!.values).toEqual([0, 3, 0, null, null]);
  });

  it("sales: two currencies are two blocks, each in its own money and with its own remembered figure", () => {
    const props = { range: { from: "2026-12-08", to: "2026-12-10" }, source: source(), timeZone: "Europe/Paris", several: true };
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
    const { days, figures } = searchTrend({ days: [{ day: "2026-12-01", ...m }, { day: "2026-12-03", ...m }], totals: m }, { from: "2026-12-01", to: "2026-12-03" });
    expect(days).toHaveLength(3);
    expect(figures.map((f) => f.values[1])).toEqual([null, null, null, null]);
  });

  it("ads: ten figures; an unsynced day and a cost per purchase without purchases are gaps, zero spend is 0", () => {
    const f = { currency: "INR", spend: "0.00", purchases: 0, purchaseValue: "0.00", roas: null, costPerPurchase: null, impressions: 0, clicks: 0, ctr: null, cpc: null, cpm: null };
    const c = { currency: "INR", totals: f, days: [{ day: "2026-12-01", state: "full", missing: [], figures: f }, { day: "2026-12-02", state: "unsynced", missing: ["META"], figures: null }] } as unknown as AdsDaysCurrency;
    const { days, figures } = adsTrend(c);
    expect(figures).toHaveLength(10);
    expect(figures.find((x) => x.key === "spend")!.values).toEqual([0, null]);
    expect(figures.find((x) => x.key === "costPerPurchase")!.values).toEqual([null, null]);
    expect(days[1].missing).toBe("Not synced yet");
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

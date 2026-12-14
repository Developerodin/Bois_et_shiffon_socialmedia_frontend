// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { docked, lineRuns, tickLabel, tipLeft, xTickIndexes } from "@/components/data/day-axis";
import { DayStack, spokenDay, type StackPlot } from "@/components/data/day-stack";
import { COUNT, isPartial, moneyFormat, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import { adsShortReason, partialKey, roasPartialName } from "@/components/performance/ads-days";
import { adsTrend } from "@/components/performance/ads-days";
import { addDays } from "@/lib/data-api";
import type { AdsDaysCurrency, AdsFigures, AdsGridDay } from "@/shared";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(cleanup);

const fig = (spend: string, roas: number | null = 2): AdsFigures => ({
  currency: "EUR", spend, purchases: 1, purchaseValue: "20.00", roas, costPerPurchase: "10.00", impressions: 1000, clicks: 12, ctr: 0.012, cpc: "0.83", cpm: "10.00",
});
const day = (d: string, state: AdsGridDay["state"], spend: string | null, missing: AdsGridDay["missing"] = []): AdsGridDay => ({ day: d, state, missing, figures: spend === null ? null : fig(spend) });
const eur = (days: AdsGridDay[], weeks?: AdsDaysCurrency["weeks"]): AdsDaysCurrency => ({ currency: "EUR", totals: fig("30.00"), days, ...(weeks ? { weeks } : {}) });

/** The campaign panel's chart: cost columns over a ROAS line, from adsTrend. */
const pair = (c: AdsDaysCurrency, more: Partial<Parameters<typeof DayStack>[0]> = {}) => {
  const t = adsTrend(c);
  const by = (k: string) => t.figures.find((f) => f.key === k)!;
  const plots: StackPlot[] = [{ series: [{ ...by("spend"), draw: "column" }] }, { series: [{ ...by("roas"), draw: "line" }] }];
  return h(DayStack, { days: t.days, weekly: t.weekly, title: "Cost and ROAS per day", plots, partialName: roasPartialName(c), partialKey: partialKey(t.weekly), ...more });
};

const DAYS: TrendDay[] = Array.from({ length: 10 }, (_, i) => ({ day: addDays("2026-11-01", i), read: true }));
const series = (key: string, values: (number | null)[], more: Partial<TrendFigure> = {}): TrendFigure => ({ key, label: key, values, ...COUNT, ...more });
const three: StackPlot[] = [
  { series: [{ ...series("impressions", DAYS.map((_, i) => 1000 + i * 100)), draw: "line" }] },
  { series: [{ ...series("clicks", DAYS.map((_, i) => 10 + i)), draw: "line" }] },
  { series: [{ ...series("orders", DAYS.map(() => 2)), draw: "column" }] },
];

/** A column's width from its path (column(): M x,… H x+w-r Q x+w,…). */
const widths = (html: string) => [...html.matchAll(/<path d="M([\d.]+),[^"]*Q([\d.]+),[\d.]+ [\d.]+,[\d.]+ V[^"]*"[^>]*data-mark="column"/g)].map((m) => Number(m[2]) - Number(m[1]));

describe("DayStack: plots on one day axis", () => {
  it("draws one to three plots, each with its own y-axis (three ticks), one canvas each", () => {
    for (const n of [1, 2, 3]) {
      const html = renderToStaticMarkup(h(DayStack, { days: DAYS, weekly: false, title: "x", plots: three.slice(0, n) }));
      expect(html.match(/<svg viewBox=/g)?.length).toBe(n);
      expect(html.match(/data-tick=""/g)?.length).toBe(3 * n);
    }
  });

  it("same-unit series share one plot: cost columns and an order value line on one money axis", () => {
    const money = moneyFormat("EUR");
    const plots: StackPlot[] = [{ series: [{ ...series("spend", DAYS.map(() => 10), money), label: "Cost", draw: "column" }, { ...series("value", DAYS.map(() => 40), money), label: "Order value", draw: "line" }] }];
    const html = renderToStaticMarkup(h(DayStack, { days: DAYS, weekly: false, title: "Cost and order value per day", plots }));
    expect(html.match(/<svg viewBox=/g)?.length).toBe(1);
    expect(html.match(/data-tick=""/g)?.length).toBe(3);
    expect(html).toContain("var(--chart-1)");
    expect(html).toContain("var(--chart-2)"); // the second series of the plot
    expect(html).toContain(">Cost<");
    expect(html).toContain(">Order value<");
  });

  it("columns are at most 24 px wide", () => {
    const html = renderToStaticMarkup(h(DayStack, { days: DAYS.slice(0, 3), weekly: false, title: "x", plots: [{ series: [{ ...series("orders", [2, 3, 4]), draw: "column" }] }] }));
    const w = widths(html);
    expect(w.length).toBe(3);
    for (const x of w) expect(x).toBeLessThanOrEqual(24);
  });

  it("no mark for an unsynced day, a lighter one for a partial day, explained by the key", () => {
    const html = renderToStaticMarkup(pair(eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "partial", "4.00", ["GOOGLE"]), day("2026-11-03", "unsynced", null, ["META"])])));
    expect(widths(html).length).toBe(2); // two columns, none for the unsynced day
    expect(html).toContain('opacity="0.6"');
    expect(html).toContain("Lighter: a day not all synced");
    expect(html).toContain(">€10<"); // currency ticks on the cost plot
    expect(html).toContain(">2×<"); // ROAS ticks as × on its own plot
    expect(html).toContain('role="group"');
    expect(renderToStaticMarkup(pair(eur([day("2026-11-03", "unsynced", null, ["META"])])))).toContain("No synced days in these dates yet.");
  });

  it("the ROAS line is lighter between points where either end is partial, broken where there is no ROAS", () => {
    const t = adsTrend(eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "full", "10.00"), day("2026-11-03", "partial", "4.00", ["GOOGLE"]), day("2026-11-04", "unsynced", null, ["META"]), day("2026-11-05", "full", "10.00")]));
    const roas = t.figures.find((f) => f.key === "roas")!.values;
    expect(lineRuns(roas, t.days.map(isPartial))).toEqual([{ idx: [0, 1], dim: false }, { idx: [1, 2], dim: true }, { idx: [4], dim: false }]);
    const weeks = adsTrend(eur([], [{ ...day("2026-11-30", "full", "5.00"), days: 7 }, { ...day("2026-12-07", "full", "1.00"), days: 1 }]));
    expect(lineRuns(weeks.figures.find((f) => f.key === "roas")!.values, weeks.days.map(isPartial))).toEqual([{ idx: [0, 1], dim: true }]);
  });

  it("the readout names the weekday, every series, and whose ROAS a partial day's is", () => {
    const c = eur([day("2026-11-22", "partial", "4.00", ["GOOGLE"])]);
    const t = adsTrend(c);
    const plots: StackPlot[] = [{ series: [{ ...t.figures[0], draw: "column" }] }, { series: [{ ...t.figures.find((f) => f.key === "roas")!, draw: "line" }] }];
    expect(spokenDay(t.days, plots, 0, false, false, roasPartialName(c))).toMatch(/^Sun,? 22 Nov: \S+ €4\.00, ROAS \(Meta only\) 2\.00×\. Partial: Google Ads not all synced\.$/);
    const unsynced = adsTrend(eur([day("2026-11-23", "unsynced", null, ["META"])]));
    const none: StackPlot[] = [{ series: [{ ...unsynced.figures[0], draw: "column" }] }];
    expect(spokenDay(unsynced.days, none, 0, false, false)).toMatch(/^Mon,? 23 Nov: not synced yet\.$/);
  });

  it("a weekly chart's key names cut weeks; no Data from when the history starts before the points", () => {
    const html = renderToStaticMarkup(pair(eur([], [{ ...day("2026-11-30", "full", "5.00"), days: 7 }, { ...day("2026-12-07", "full", "1.00"), days: 1 }]), { dataFrom: "2026-06-01" }));
    expect(html).toContain("Lighter: a week not all in range, or not all synced");
    expect(html).not.toContain("Data from");
    expect(renderToStaticMarkup(pair(eur([day("2026-11-01", "unsynced", null, ["META"]), day("2026-11-02", "full", "1.00")]), { dataFrom: "2026-11-02" }))).toContain("Data from");
  });

  it("a trend line only where asked: dashed, keyed Trend, with its words", () => {
    const rising = series("impressions", DAYS.map((_, i) => 1000 + i * 120));
    const html = renderToStaticMarkup(h(DayStack, { days: DAYS, weekly: false, title: "x", plots: [{ series: [{ ...rising, draw: "line", trend: true }] }, { series: [{ ...series("v", DAYS.map(() => 5)), draw: "line" }] }] }));
    expect(html.match(/data-mark="trend"/g)?.length).toBe(1);
    expect(html).toContain("Trend: rising, about 120 a day");
    expect(renderToStaticMarkup(h(DayStack, { days: DAYS, weekly: false, title: "x", plots: [three[0]] }))).not.toContain('data-mark="trend"');
  });
});

describe("DayStack: one crosshair, keyboard and the docked readout", () => {
  it("arrow keys move one crosshair through every plot; the readout is announced and docked on a narrow box", () => {
    const { container, getByRole } = render(h(DayStack, { days: DAYS, weekly: false, title: "Impressions, clicks and orders per day", plots: three }));
    const group = getByRole("group");
    expect(group.getAttribute("aria-label")).toMatch(/^Impressions, clicks and orders per day: impressions \(line\), clicks \(line\), orders \(columns\), 1 Nov to 10 Nov\. Use the left and right arrow keys to read each day\.$/);
    expect(container.querySelectorAll("[data-cross]").length).toBe(0);
    fireEvent.keyDown(group, { key: "ArrowRight" }); // from the last day with data
    const lines = [...container.querySelectorAll("line[data-cross]")];
    expect(lines.length).toBe(3);
    expect(new Set(lines.map((l) => l.getAttribute("x1"))).size).toBe(1); // one day in every plot
    const live = container.querySelector('[aria-live="polite"]')!;
    expect(live.textContent).toMatch(/^Tue,? 10 Nov: impressions 1,900, clicks 19, orders 2\.$/);
    // jsdom measures 0 px: the narrowest canvas, so the readout is the one docked line.
    expect(container.textContent).toMatch(/Tue,? 10 Nov · 1,900 · 19 · 2/);
    fireEvent.keyDown(group, { key: "Home" });
    expect(live.textContent).toMatch(/^Sun,? 1 Nov:/);
    fireEvent.keyDown(group, { key: "Escape" });
    expect(container.querySelectorAll("[data-cross]").length).toBe(0);
  });
});

describe("the readout's place and the day ticks (moved from the pair chart)", () => {
  it("floats beside the crosshair, never on it or over the y-ticks; docks on a plot too narrow for a card on either side", () => {
    // L 60, plot 600 wide, canvas 668: left 55 % → right of the crosshair; else left of it.
    expect(tipLeft(100, 60, 600, 668)).toBe(112);
    expect(tipLeft(500, 60, 600, 668)).toBe(500 - 12 - 192);
    expect(tipLeft(300, 60, 600, 668)).toBe(312);
    expect(tipLeft(400, 60, 600, 668)).toBe(196);
    expect(tipLeft(240, 200, 300, 520)).toBeGreaterThanOrEqual(200); // clamped to the plot's left edge
    expect(docked(250)).toBe(true); // a phone's plot
    expect(docked(440)).toBe(false); // the campaign panel's
    expect(docked(380)).toBe(true);
  });

  it("names the year on the ticks only when the points span two calendar years", () => {
    expect(tickLabel("2025-12-08", true, true)).toMatch(/Dec.*2025/);
    expect(tickLabel("2025-12-08", false, true)).toMatch(/8 Dec 2025|Dec 8, 2025/);
    expect(tickLabel("2026-06-08", true, false)).not.toMatch(/2026/);
  });

  it("ticks each Monday on a wide daily canvas, first / middle / last otherwise", () => {
    const pts = adsTrend(eur(Array.from({ length: 30 }, (_, i) => day(`2026-11-${String(i + 1).padStart(2, "0")}`, "full", "1.00")))).days;
    expect(xTickIndexes(pts, 960, 880, false).map((i) => pts[i].day)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(xTickIndexes(pts, 520, 440, false)).toEqual([0, 14, 29]);
    expect(xTickIndexes(pts, 360, 280, false)).toEqual([0, 29]);
  });
});

describe("DayStack: the phone's docked line", () => {
  it("says a partial day's short reason and a missing value as a dash", () => {
    const c = eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "partial", "4.00", ["GOOGLE"]), day("2026-11-03", "full", "0.00")]);
    c.days[2].figures!.roas = null;
    const { container, getByRole } = render(pair(c, { shortReason: adsShortReason(c) }));
    const group = getByRole("group");
    fireEvent.keyDown(group, { key: "ArrowRight" }); // the last day: nothing spent, no ROAS
    expect(container.textContent).toMatch(/Tue,? 3 Nov · €0\.00 · —/);
    expect(container.querySelector('[aria-live="polite"]')!.textContent).toMatch(/ROAS —\.$/);
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(container.textContent).toMatch(/Mon,? 2 Nov · €4\.00 · 2\.00× · not all synced/);
    const weeks = eur([], [{ ...day("2026-11-30", "full", "5.00"), days: 7 }, { ...day("2026-12-07", "full", "1.00"), days: 3 }]);
    const w = render(pair(weeks, { shortReason: adsShortReason(weeks) }));
    fireEvent.keyDown(w.container.querySelector("[role=group]")!, { key: "End" });
    expect(w.container.textContent).toMatch(/Week of 7 Dec \(3 days\) · €1\.00 · 2\.00× · 3 days/);
  });
});

describe("chart files use tokens only", () => {
  it("no hex colour literal in the new chart files", () => {
    for (const f of ["components/data/day-stack.tsx", "components/data/trend-fit.ts"]) {
      expect(readFileSync(path.resolve(__dirname, "..", f), "utf8"), f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});


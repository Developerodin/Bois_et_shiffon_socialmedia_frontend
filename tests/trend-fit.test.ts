import { describe, expect, it } from "vitest";
import { COUNT, moneyFormat, type TrendDay } from "@/components/data/trend-chart";
import { fitAt, trendFit, trendWords } from "@/components/data/trend-fit";
import { addDays } from "@/lib/data-api";

const daysFrom = (start: string, n: number, step = 1): TrendDay[] => Array.from({ length: n }, (_, i) => ({ day: addDays(start, i * step) }));

describe("trend fit (least squares over full points)", () => {
  it("finds a known slope, x being the real day offset", () => {
    const days = daysFrom("2026-11-01", 10);
    const fit = trendFit(days, days.map((_, i) => 10 + 2 * i))!;
    expect(fit.slope).toBeCloseTo(2, 10);
    expect(fit.intercept).toBeCloseTo(10, 10);
    expect(fitAt(fit, days, 9)).toBeCloseTo(28, 10);
    expect(trendWords(fit, days, COUNT, false)).toBe("rising, about 2 a day");
  });

  it("skips gaps by their real offset, and partial points", () => {
    // Day 3 not synced (null), day 5 partial with an outlier, a partial last day: the slope stays exact.
    const days = daysFrom("2026-11-01", 12).map((d, i) => ({ ...d, partial: i === 5 || i === 11 ? "not all synced" : null }));
    const values = days.map((_, i) => (i === 3 ? null : i === 5 || i === 11 ? 9_999 : 100 - 3 * i));
    const fit = trendFit(days, values)!;
    expect(fit.slope).toBeCloseTo(-3, 10);
    expect(fit.first).toBe(0);
    expect(fit.last).toBe(10); // the partial last day is not part of the line
    expect(trendWords(fit, days, moneyFormat("EUR"), false)).toMatch(/^falling, about €3(\.00)? a day$/);
  });

  it("weekly mode says a week; a cut week is not a full point", () => {
    const weeks = daysFrom("2026-08-03", 9, 7).map((d, i) => ({ ...d, days: i === 8 ? 3 : 7 }));
    const fit = trendFit(weeks, weeks.map((_, i) => (i === 8 ? 0 : 100 + 70 * i)))!;
    expect(fit.slope).toBeCloseTo(10, 10); // per day
    expect(fit.last).toBe(7);
    expect(trendWords(fit, weeks, COUNT, true)).toBe("rising, about 70 a week");
  });

  it("a count's step is whole", () => {
    const days = daysFrom("2026-11-01", 10);
    const fit = trendFit(days, days.map((_, i) => 30_000 - 366.51 * i))!;
    expect(trendWords(fit, days, COUNT, false)).toBe("falling, about 367 a day");
  });

  it("none with fewer than 7 full points", () => {
    const days = daysFrom("2026-11-01", 8).map((d, i) => ({ ...d, partial: i < 2 ? "x" : null }));
    expect(trendFit(days, days.map((_, i) => i))).toBeNull();
    expect(trendFit(daysFrom("2026-11-01", 7), [1, 2, 3, 4, 5, 6, 7])).not.toBeNull();
  });

  it("flat when the line moves under 5% of the average over its span", () => {
    const days = daysFrom("2026-11-01", 10);
    const fit = trendFit(days, days.map((_, i) => 1000 + (i % 2 ? 3 : -3)))!;
    expect(trendWords(fit, days, COUNT, false)).toBe("flat");
  });
});

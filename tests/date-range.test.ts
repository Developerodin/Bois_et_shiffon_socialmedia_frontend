import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DateRangeFilter } from "@/components/data/date-range";
import { change, PRESETS, presetEnd, presetRange, rangeDays, readRange, withRange, zoneToday } from "@/lib/data-api";

const today = "2026-11-23";
const params = (href: string) => new URL(href).searchParams;

describe("date range in the URL", () => {
  it("survives a reload: what withRange writes, readRange reads back, other parameters kept", () => {
    const href = withRange("https://app.test/performance?tab=search", { from: "2026-10-01", to: "2026-10-31" });
    expect(params(href).get("tab")).toBe("search");
    expect(readRange(params(href), today)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
  });

  it("falls back to the last 28 days for a missing, reversed, malformed or over-3,660-day range", () => {
    const last28 = { from: "2026-10-27", to: today };
    for (const q of ["", "?from=2026-11-10&to=2026-11-01", "?from=2026-1-1&to=2026-11-01", "?from=2016-10-25&to=2026-11-02"]) {
      expect(readRange(params(`https://app.test/performance${q}`), today)).toEqual(last28);
    }
  });

  it("accepts the 12 months preset and custom days of several years, up to 3,660", () => {
    expect(PRESETS).toEqual([7, 28, 90, 365]);
    const r = presetRange(365, today);
    expect(rangeDays(r)).toBe(365);
    expect(readRange(params(withRange("https://app.test/", r)), today)).toEqual(r);
    for (const long of [{ from: "2025-03-27", to: "2026-12-20" }, { from: "2016-10-26", to: "2026-11-02" }]) {
      expect(readRange(params(withRange("https://app.test/", long)), today)).toEqual(long);
    }
  });

  it("labels the 365-day preset '12 months' in the filter", () => {
    const html = renderToStaticMarkup(createElement(DateRangeFilter, { range: presetRange(365, today), end: today, onChange: () => {} }));
    expect(html).toContain("12 months");
    expect(html).not.toContain("365 days");
  });
});

describe("presetEnd", () => {
  it("ends yesterday, or on the last synced day when that is earlier", () => {
    expect(presetEnd(today)).toBe("2026-11-22");
    expect(presetEnd(today, null)).toBe("2026-11-22");
    expect(presetEnd(today, "2026-11-20")).toBe("2026-11-20");
    expect(presetEnd(today, today)).toBe("2026-11-22");
  });

  it("keeps the preset's length when the end moves back", () => {
    const r = presetRange(28, presetEnd(today, "2026-11-20"));
    expect(r).toEqual({ from: "2026-10-24", to: "2026-11-20" });
    expect(rangeDays(r)).toBe(28);
  });
});

describe("zoneToday", () => {
  it("is the brand's date, not UTC's", () => {
    const now = new Date("2026-11-23T23:30:00Z");
    expect(zoneToday("Europe/Paris", now)).toBe("2026-11-24");
    expect(zoneToday("UTC", now)).toBe("2026-11-23");
    expect(zoneToday("Not/AZone", now)).toBe("2026-11-23");
  });
});

describe("change", () => {
  it("is a signed percentage, or null with nothing before", () => {
    expect(change(112, 100)).toBe("+12%");
    expect(change(97, 100)).toBe("−3%");
    expect(change(5, 0)).toBeNull();
  });
});

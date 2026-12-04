import { describe, expect, it, vi } from "vitest";
import { bothTimes, brandZoneOf, usableZone, yourTime, yourTimeHint, type Zones } from "@/lib/zoned-time";

// Owner, 2026-12-04: the brand's time first, the viewer's own beside it when the clocks differ ("09:00 (14:30 your time)").
const KOL = "Asia/Kolkata";
const NY = "America/New_York";
const L = "en-GB";
const z = (brand: string, viewer: string): Zones => ({ brand, viewer });

describe("bothTimes", () => {
  it("New York brand, Kolkata viewer: the brand's 09:00 then 19:30 your time", () => {
    // 09:00 EST on 4 Dec = 14:00Z = 19:30 IST, same day.
    expect(bothTimes("2026-12-04T14:00:00Z", z(NY, KOL), "time", { locale: L })).toBe("09:00 (19:30 your time)");
  });
  it("once when the clocks agree, even under another name (Calcutta = Kolkata)", () => {
    expect(bothTimes("2026-12-04T14:00:00Z", z(KOL, "Asia/Calcutta"), "time", { locale: L })).toBe("19:30");
    expect(bothTimes("2026-12-04T14:00:00Z", z(KOL, KOL), "dayTime", { locale: L })).toBe("4 Dec, 19:30");
  });
  it("the viewer's part names its day when it falls on another one", () => {
    // 23:00 IST on 4 Dec = 17:30Z = 12:30 EST on 4 Dec (same day); 03:00 IST on 5 Dec = 21:30Z on 4 Dec = 16:30 EST on 4 Dec.
    expect(bothTimes("2026-12-04T21:30:00Z", z(KOL, NY), "dayTime", { locale: L })).toBe("5 Dec, 03:00 (4 Dec, 16:30 your time)");
    expect(bothTimes("2026-12-04T21:30:00Z", z(KOL, NY), "time", { locale: L })).toBe("03:00 (4 Dec, 16:30 your time)");
  });
  it("full: weekday, the year only when it isn't this year's (in the brand's zone)", () => {
    const now = new Date("2026-12-04T00:00:00Z");
    expect(bothTimes("2026-12-08T04:30:00Z", z(KOL, KOL), "full", { locale: L, now })).toBe("Tue 8 Dec, 10:00");
    expect(bothTimes("2027-01-08T04:30:00Z", z(KOL, KOL), "full", { locale: L, now })).toBe("Fri, 8 Jan 2027, 10:00");
  });
  it("clock: the time alone on the brand's today, else day and time", () => {
    const now = new Date("2026-12-04T10:00:00Z"); // 15:30 IST on 4 Dec
    expect(bothTimes("2026-12-04T04:30:00Z", z(KOL, KOL), "clock", { locale: L, now })).toBe("10:00");
    expect(bothTimes("2026-12-03T04:30:00Z", z(KOL, KOL), "clock", { locale: L, now })).toBe("3 Dec, 10:00");
    expect(bothTimes("2026-12-04T04:30:00Z", z(KOL, NY), "clock", { locale: L, now })).toBe("10:00 (3 Dec, 23:30 your time)");
  });
  it("24-hour in any locale: 14:30, never 02:30 PM", () => {
    const now = new Date("2026-12-04T09:00:00Z");
    for (const style of ["time", "dayTime", "full", "clock"] as const) {
      const text = bothTimes("2026-12-04T09:00:00Z", z(KOL, NY), style, { locale: "en-US", now });
      expect(text).toMatch(/14:30/);
      expect(text).not.toMatch(/AM|PM/i);
    }
  });
  it("date: the brand's day only, never a second one", () => {
    expect(bothTimes("2026-12-04T21:30:00Z", z(KOL, NY), "date", { locale: L })).toBe("5 Dec 2026");
  });
});

describe("yourTime and the input hint", () => {
  it("is null when the clocks agree", () => {
    expect(yourTime("2026-12-04T14:00:00Z", z(KOL, KOL), { locale: L })).toBeNull();
    expect(yourTimeHint("2026-12-04T14:00:00Z", z(KOL, KOL), { locale: L })).toBeNull();
  });
  it("names the viewer's time, with the day when it differs", () => {
    expect(yourTime("2026-12-04T04:30:00Z", z(KOL, NY), { locale: L })).toBe("3 Dec, 23:30 your time");
    expect(yourTimeHint("2026-12-04T14:00:00Z", z(NY, KOL), { locale: L })).toBe("= 19:30 your time");
  });
});

describe("brandZoneOf: one reading of the server's answer", () => {
  it("a set zone", () => {
    expect(brandZoneOf({ timeZone: KOL, timeZoneSet: true })).toEqual({ zone: KOL, set: true });
  });
  it("unset: UTC, as the server judges it, and flagged", () => {
    expect(brandZoneOf({ timeZone: "UTC", timeZoneSet: false })).toEqual({ zone: "UTC", set: false });
    // An older server: null means never set.
    expect(brandZoneOf({ timeZone: null })).toEqual({ zone: "UTC", set: false });
    expect(brandZoneOf({ timeZone: KOL })).toEqual({ zone: KOL, set: true });
    // No timeZone key at all: unset.
    expect(brandZoneOf({})).toEqual({ zone: "UTC", set: false });
  });
  it("a zone the browser doesn't know reads as UTC, unset", () => {
    expect(brandZoneOf({ timeZone: "Mars/Olympus", timeZoneSet: true })).toEqual({ zone: "UTC", set: false });
  });
});

describe("usableZone: a zone the server sends, as this browser can format it", () => {
  it("is the zone when the browser knows it, null when no name of it is known", () => {
    expect(usableZone("Europe/Kyiv")).toBe("Europe/Kyiv");
    expect(usableZone("Mars/Olympus")).toBeNull();
  });
  it("falls back to the older name on a browser that knows only that one (ICU before 2022)", () => {
    const Real = Intl.DateTimeFormat;
    const spy = vi.spyOn(Intl, "DateTimeFormat").mockImplementation((function (locale?: string, o?: Intl.DateTimeFormatOptions) {
      if (o?.timeZone === "Europe/Kyiv") throw new RangeError("Invalid time zone specified: Europe/Kyiv");
      return new Real(locale, o);
    }) as typeof Intl.DateTimeFormat);
    try {
      expect(usableZone("Europe/Kyiv")).toBe("Europe/Kiev");
      expect(brandZoneOf({ timeZone: "Europe/Kyiv", timeZoneSet: true })).toEqual({ zone: "Europe/Kiev", set: true });
    } finally {
      spy.mockRestore();
    }
  });
});

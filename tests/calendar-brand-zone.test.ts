import { beforeAll, describe, expect, it } from "vitest";
import { dayKey, gridRange, groupByDay, monthGrid, newPostTime, shortTime, zoneMonth } from "@/lib/calendar-month";
import { channelCounts } from "@/lib/social-channels";
import { dayStart, shortDay, zoneDay } from "@/lib/zoned-time";

// The viewer's browser in New York; the brand in Kolkata or Paris. Every result must follow the brand's zone.
beforeAll(() => {
  process.env.TZ = "America/New_York";
});

const KOL = "Asia/Kolkata";
const PAR = "Europe/Paris";

describe("a post's day in the brand's zone", () => {
  it("01:00 on 3 Dec in Kolkata (19:30Z on 2 Dec) is on 3 Dec, though UTC and New York say 2 Dec", () => {
    const at = new Date("2026-12-02T19:30:00Z");
    expect(zoneDay(at, KOL)).toBe("2026-12-03");
    expect(dayKey(at)).toBe("2026-12-02");
    const g = groupByDay([{ id: "a", scheduledFor: at.toISOString() }], KOL);
    expect([...g.keys()]).toEqual(["2026-12-03"]);
    expect(shortTime(at.toISOString(), KOL)).toMatch(/^01.00$/);
  });
  it("midnight in the brand's zone has no time shown, wherever the browser is", () => {
    expect(shortTime("2026-12-02T18:30:00Z", KOL)).toBeNull();
    expect(shortTime("2026-12-02T18:30:00Z", PAR)).not.toBeNull();
  });
  it("year edge: 00:30 on 1 Jan in Paris is in January 2027, though New York is still on 31 Dec", () => {
    const at = new Date("2026-12-31T23:30:00Z");
    expect(zoneDay(at, PAR)).toBe("2027-01-01");
    expect(zoneMonth(at, PAR)).toEqual({ y: 2027, m: 0 });
    expect(zoneMonth(at, "America/New_York")).toEqual({ y: 2026, m: 11 });
    expect(channelCounts([{ channel: "INSTAGRAM_POST", status: "SCHEDULED", scheduledFor: at.toISOString() }], "INSTAGRAM_POST", { y: 2027, m: 0 }, PAR).scheduled).toBe(1);
    expect(channelCounts([{ channel: "INSTAGRAM_POST", status: "SCHEDULED", scheduledFor: at.toISOString() }], "INSTAGRAM_POST", { y: 2026, m: 11 }, PAR).scheduled).toBe(0);
  });
});

describe("the month's read covers the brand's month edges", () => {
  it("Kolkata: December 2026's grid (30 Nov to 3 Jan) is IST midnights", () => {
    expect(gridRange(monthGrid(2026, 11), KOL)).toEqual({ from: "2026-11-29T18:30:00.000Z", to: "2027-01-03T18:30:00.000Z" });
  });
  it("Paris across DST: March 2026's grid starts in CET and ends in CEST; October's the other way", () => {
    // March 2026: Mon 23 Feb to Sun 5 Apr.
    expect(gridRange(monthGrid(2026, 2), PAR)).toEqual({ from: "2026-02-22T23:00:00.000Z", to: "2026-04-05T22:00:00.000Z" });
    // October 2026: Mon 28 Sep to Sun 1 Nov.
    expect(gridRange(monthGrid(2026, 9), PAR)).toEqual({ from: "2026-09-27T22:00:00.000Z", to: "2026-11-01T23:00:00.000Z" });
  });
  it("the DST days are 23 and 25 hours long in Paris", () => {
    expect(dayStart("2026-03-30", PAR).getTime() - dayStart("2026-03-29", PAR).getTime()).toBe(23 * 3_600_000);
    expect(dayStart("2026-10-26", PAR).getTime() - dayStart("2026-10-25", PAR).getTime()).toBe(25 * 3_600_000);
  });
  it("a post late on the DST day stays on it", () => {
    expect(zoneDay(new Date("2026-03-29T21:30:00Z"), PAR)).toBe("2026-03-29");
    expect(zoneDay(new Date("2026-03-29T22:30:00Z"), PAR)).toBe("2026-03-30");
    expect(zoneDay(new Date("2026-10-25T22:30:00Z"), PAR)).toBe("2026-10-25");
    expect(zoneDay(new Date("2026-10-25T23:30:00Z"), PAR)).toBe("2026-10-26");
  });
  it("the grid's dates themselves don't move with the browser's DST (New York changes on other days)", () => {
    const g = monthGrid(2026, 2);
    expect(dayKey(g[0])).toBe("2026-02-23");
    expect(g.map((d) => dayKey(d))).toContain("2026-03-08");
    expect(new Set(g.map((d) => dayKey(d))).size).toBe(g.length);
  });
});

describe("Today in the brand's zone", () => {
  it("at 20:00 on 30 Nov in New York it is already 1 Dec in Kolkata", () => {
    const now = new Date("2026-12-01T01:00:00Z");
    expect(zoneMonth(now, KOL)).toEqual({ y: 2026, m: 11 });
    expect(zoneMonth(now, "America/New_York")).toEqual({ y: 2026, m: 10 });
    expect(zoneDay(now, KOL)).toBe("2026-12-01");
  });
});

describe("New post from a day, in the brand's zone", () => {
  it("a future day starts at 10:00 there", () => {
    expect(newPostTime("2026-12-03", new Date("2026-12-01T12:00:00Z"), KOL)).toBe("2026-12-03T10:00");
  });
  it("today starts at the next whole hour of the brand's clock, not the browser's", () => {
    // 15:20 IST (04:50 in New York).
    expect(newPostTime("2026-12-03", new Date("2026-12-03T09:50:00Z"), KOL)).toBe("2026-12-03T16:00");
  });
  it("a day over in the brand's zone starts undated, though it is still that day in New York", () => {
    // 23:20 on 3 Dec New York is 09:50 on 4 Dec IST.
    const now = new Date("2026-12-04T04:20:00Z");
    expect(newPostTime("2026-12-03", now, KOL)).toBeNull();
    expect(newPostTime("2026-12-04", now, KOL)).toBe("2026-12-04T10:00");
  });
  it("after 23:00 in the brand's zone today starts undated", () => {
    expect(newPostTime("2026-12-03", new Date("2026-12-03T17:35:00Z"), KOL)).toBeNull();
  });
  it("skips the hour Paris's spring-forward leaves out", () => {
    // 01:30 CET on 29 Mar: 02:00 doesn't exist, so 03:00 would be next, but 10:00 comes first.
    expect(newPostTime("2026-03-29", new Date("2026-03-29T00:30:00Z"), PAR)).toBe("2026-03-29T10:00");
    // 09:30 CEST on 29 Mar.
    expect(newPostTime("2026-03-29", new Date("2026-03-29T07:30:00Z"), PAR)).toBe("2026-03-29T10:00");
    // 10:30 CET on 25 Oct (after fall-back).
    expect(newPostTime("2026-10-25", new Date("2026-10-25T09:30:00Z"), PAR)).toBe("2026-10-25T11:00");
  });
  it("31 Dec into 1 Jan", () => {
    expect(newPostTime("2027-01-01", new Date("2026-12-31T22:00:00Z"), PAR)).toBe("2027-01-01T10:00");
    expect(newPostTime("2026-12-31", new Date("2026-12-31T22:00:00Z"), PAR)).toBeNull();
  });
});

describe("a post's day beside the calendar (the post panel's header, an agent's waiting list)", () => {
  // Midday on a day in Kolkata: shown with that day's words in any locale the viewer has.
  const noonIst = (day: string) => shortDay(`${day}T06:30:00Z`, KOL);
  it("00:15 on 3 Dec in Kolkata (18:45Z on 2 Dec) shows 3 Dec, though it is still 2 Dec in New York", () => {
    const iso = "2026-12-02T18:45:00Z";
    expect(shortDay(iso, KOL)).toBe(noonIst("2026-12-03"));
    expect(shortDay(iso, KOL)).not.toBe(noonIst("2026-12-02"));
    expect(shortDay(iso, "America/New_York")).toBe(noonIst("2026-12-02"));
  });
  it("23:45 on 2 Dec in Kolkata (18:15Z) shows 2 Dec", () => {
    expect(shortDay("2026-12-02T18:15:00Z", KOL)).toBe(noonIst("2026-12-02"));
  });
  it("year edge: 00:30 on 1 Jan IST (19:00Z on 31 Dec) shows 1 Jan", () => {
    expect(shortDay("2026-12-31T19:00:00Z", KOL)).toBe(noonIst("2027-01-01"));
    expect(shortDay("2026-12-31T19:00:00Z", "America/New_York")).toBe(noonIst("2026-12-31"));
  });
});

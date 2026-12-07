import { describe, expect, it } from "vitest";
import { nextOffsetChange } from "@/lib/zone-info";

const change = (zone: string, now: string) => {
  const c = nextOffsetChange(zone, new Date(now));
  return c && { at: c.at.toISOString(), from: c.from, to: c.to };
};

describe("nextOffsetChange", () => {
  it("finds Paris's spring-forward and fall-back to the minute", () => {
    expect(change("Europe/Paris", "2026-03-28T12:00:00Z")).toEqual({ at: "2026-03-29T01:00:00.000Z", from: 60, to: 120 });
    expect(change("Europe/Paris", "2026-10-24T12:00:00Z")).toEqual({ at: "2026-10-25T01:00:00.000Z", from: 120, to: 60 });
  });
  it("finds New York's changes", () => {
    expect(change("America/New_York", "2026-03-01T00:00:00Z")).toEqual({ at: "2026-03-08T07:00:00.000Z", from: -300, to: -240 });
    expect(change("America/New_York", "2026-10-30T00:00:00Z")).toEqual({ at: "2026-11-01T06:00:00.000Z", from: -240, to: -300 });
  });
  it("finds the southern hemisphere's change", () => {
    // Sydney leaves daylight saving on the first Sunday of April 2027 (03:00 AEDT = 16:00Z the day before).
    expect(change("Australia/Sydney", "2027-03-20T00:00:00Z")).toEqual({ at: "2027-04-03T16:00:00.000Z", from: 660, to: 600 });
  });
  it("ends when now is seconds past the minute exactly a day before a change", () => {
    expect(change("Europe/Paris", "2027-03-27T01:00:00.004Z")).toEqual({ at: "2027-03-28T01:00:00.000Z", from: 60, to: 120 });
    expect(change("Europe/Paris", "2027-03-27T01:00:30Z")).toEqual({ at: "2027-03-28T01:00:00.000Z", from: 60, to: 120 });
    expect(change("America/New_York", "2027-03-13T07:00:00.010Z")).toEqual({ at: "2027-03-14T07:00:00.000Z", from: -300, to: -240 });
  });
  it("has none for a zone without clock changes", () => {
    expect(change("Asia/Kolkata", "2026-12-07T00:00:00Z")).toBeNull();
    expect(change("UTC", "2026-12-07T00:00:00Z")).toBeNull();
  });
  it("finds Casablanca's change around Ramadan, not only daylight saving", () => {
    const c = nextOffsetChange("Africa/Casablanca", new Date("2026-01-01T00:00:00Z"));
    expect(c).not.toBeNull();
    expect(c!.at.getTime()).toBeGreaterThan(Date.parse("2026-01-01T00:00:00Z"));
    expect(Math.abs(c!.to - c!.from)).toBe(60);
  });
});

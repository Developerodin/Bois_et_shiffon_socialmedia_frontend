import { describe, expect, it } from "vitest";
import { draftValue, nextWeekdayAt, scheduleDirty, scheduleSummary } from "@/lib/posting-slots";

describe("nextWeekdayAt", () => {
  const now = new Date("2026-12-04T10:00:00Z"); // a Friday
  it("finds the next given weekday in the brand zone, at its wall time", () => {
    expect(nextWeekdayAt(0, "18:30", "Europe/Paris", now)?.toISOString()).toBe("2026-12-06T17:30:00.000Z");
    expect(nextWeekdayAt(5, "09:00", "Asia/Kolkata", now)?.toISOString()).toBe("2026-12-04T03:30:00.000Z");
  });
});

describe("scheduleDirty", () => {
  const saved = { days: [1, 3, 5], time: "09:00" };
  it("treats no days as channel defaults, whatever time was typed", () => {
    expect(scheduleDirty({ days: [], time: "18:30" }, null)).toBe(false);
    expect(scheduleDirty({ days: [], time: "nonsense" }, null)).toBe(false);
    expect(scheduleDirty({ days: [], time: "09:00" }, saved)).toBe(true);
  });
  it("compares the sorted days and the normalised time", () => {
    expect(scheduleDirty({ days: [5, 1, 3], time: "9:00" }, saved)).toBe(false);
    expect(scheduleDirty({ days: [1, 3], time: "09:00" }, saved)).toBe(true);
    expect(scheduleDirty({ days: [1, 3, 5], time: "18:30" }, saved)).toBe(true);
  });
  it("is dirty with a time that isn't one, and draftValue says so", () => {
    expect(scheduleDirty({ days: [1], time: "25:00" }, saved)).toBe(true);
    expect(draftValue({ days: [1], time: "25:00" })).toBeUndefined();
    expect(draftValue({ days: [3, 1], time: "1830" })).toEqual({ days: [1, 3], time: "18:30" });
  });
});

describe("scheduleSummary", () => {
  it("names the days Monday first, the time and the zone", () => {
    const [lead] = scheduleSummary({ days: [5, 1, 3], time: "09:00" }, "Asia/Kolkata");
    expect(lead).toContain("on Monday, Wednesday and Friday");
    expect(lead).toContain("at 09:00 Kolkata time");
  });
  it("handles one, two and seven days, and Sunday last", () => {
    expect(scheduleSummary({ days: [0], time: "18:30" }, "Europe/Paris")[0]).toContain("on Sunday at 18:30 Paris time");
    expect(scheduleSummary({ days: [0, 2], time: "08:00" }, "UTC")[0]).toContain("on Tuesday and Sunday at 08:00 UTC");
    expect(scheduleSummary({ days: [0, 1, 2, 3, 4, 5, 6], time: "08:00" }, "UTC")[0]).toContain("every day at 08:00 UTC");
  });
  it("states the Planner's rules: one a channel a day, campaigns, 30 days, YouTube, existing posts", () => {
    const all = scheduleSummary({ days: [1], time: "09:00" }, "UTC").join(" ");
    expect(all).toContain("At most one post per channel a day");
    expect(all).toContain("Campaigns with an end date use these days first");
    expect(all).toContain("next 30 days");
    expect(all).toContain("YouTube videos are never dated");
    expect(all).toContain("keep their date");
  });
  it("names a saved zone this runtime can't format, never UTC", () => {
    expect(scheduleSummary({ days: [1], time: "09:00" }, "Mars/Olympus")[0]).toContain("at 09:00 Olympus time");
  });
  it("explains channel defaults at 09:00 in the zone", () => {
    const all = scheduleSummary(null, "Asia/Kolkata").join(" ");
    expect(all).toContain("each channel's usual days at 09:00 Kolkata time");
    expect(all).toContain("any day in the campaign");
    expect(all).toContain("YouTube videos are never dated");
  });
  it("finds a Sunday across the year's end", () => {
    // Thu 31 Dec 2026 in Kolkata: the next Sunday is 3 Jan 2027.
    expect(nextWeekdayAt(0, "09:00", "Asia/Kolkata", new Date("2026-12-31T10:00:00Z"))?.toISOString()).toBe("2027-01-03T03:30:00.000Z");
  });
});

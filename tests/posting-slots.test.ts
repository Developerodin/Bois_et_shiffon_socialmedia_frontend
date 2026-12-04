import { describe, expect, it } from "vitest";
import { nextWeekdayAt } from "@/lib/posting-slots";

describe("nextWeekdayAt", () => {
  const now = new Date("2026-12-04T10:00:00Z"); // a Friday
  it("finds the next given weekday in the brand zone, at its wall time", () => {
    expect(nextWeekdayAt(0, "18:30", "Europe/Paris", now)?.toISOString()).toBe("2026-12-06T17:30:00.000Z");
    expect(nextWeekdayAt(5, "09:00", "Asia/Kolkata", now)?.toISOString()).toBe("2026-12-04T03:30:00.000Z");
  });
});

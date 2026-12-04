import { describe, expect, it, vi } from "vitest";
import { bothTimes, formatter, wallIn, yourTime } from "@/lib/zoned-time";

/** Web L1: formatters are built once per locale and options and reused; the output is what toLocale*String gives. */
describe("formatter cache", () => {
  it("returns the same formatter for the same locale and options, another for another zone", () => {
    const a = formatter("en-GB", { timeZone: "Europe/Paris", hour: "2-digit" });
    expect(formatter("en-GB", { timeZone: "Europe/Paris", hour: "2-digit" })).toBe(a);
    expect(formatter("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit" })).not.toBe(a);
  });
  it("formats as toLocaleString does", () => {
    const at = new Date("2026-12-04T09:05:00Z");
    const o = { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
    expect(formatter("en-GB", o).format(at)).toBe(at.toLocaleString("en-GB", o));
  });
  it("repeated wallIn, yourTime and bothTimes calls build no new formatter", () => {
    const at = "2026-12-04T09:05:00Z";
    const z = { brand: "Europe/Paris", viewer: "America/New_York" };
    // Warm the cache for these zones and styles.
    wallIn(new Date(at), z.brand);
    yourTime(at, z);
    bothTimes(at, z, "dayTime");
    const spy = vi.spyOn(Intl, "DateTimeFormat");
    try {
      for (let i = 0; i < 50; i++) {
        wallIn(new Date(at), z.brand);
        yourTime(at, z);
        bothTimes(at, z, "dayTime");
      }
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

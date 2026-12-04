import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { panelZone } from "@/components/workspace/release-panel";

/** Web L2: one zone for the whole release panel, the post view's first (it is polled), else the time-zone read. */
const times = (zone: string | undefined, failed = false) => ({ zone, viewer: "America/New_York", failed }) as never;

describe("panelZone", () => {
  it("takes the post view's zone over the time-zone read", () => {
    expect(panelZone({ date: { timeZone: "Europe/Paris" } }, times("UTC"))).toEqual({ zone: "Europe/Paris", ready: true });
  });
  it("falls back to the time-zone read, and waits for it", () => {
    expect(panelZone(null, times("Asia/Kolkata"))).toEqual({ zone: "Asia/Kolkata", ready: true });
    expect(panelZone({}, times(undefined))).toEqual({ zone: "America/New_York", ready: false });
    expect(panelZone({}, times("UTC", true)).ready).toBe(false);
  });
  it("a zone this browser can't format is not ready", () => {
    expect(panelZone({ date: { timeZone: "Not/AZone" } }, times("UTC")).ready).toBe(false);
  });
  it("the approve check, Planned not booked, the publish form and Story by hand all read it", () => {
    const src = readFileSync("components/workspace/release-panel.tsx", "utf8");
    expect(src.match(/panelZone\(data, times\)/g)).toHaveLength(3);
    expect(src).toContain("const dateCheck = { zone: pz.zone,");
    expect(src).toContain("{pz.ready && plannedNotBooked(status, data) && <PlannedNotBooked scheduledFor={data.scheduledFor!} zone={pz.zone}");
    // Only panelZone's own fallback reads the time-zone read directly.
    expect(src.match(/times\.zone \?\? times\.viewer/g)).toHaveLength(1);
  });
});

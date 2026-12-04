import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bothTimes, zonedDayTime } from "@/lib/zoned-time";
import { dateText } from "@/components/workspace/post-date-field";

/** Web L8: one copy of each helper the merges duplicated, and one "(… your time)" wording. */
const src = (p: string) => readFileSync(p, "utf8");

describe("one copy each", () => {
  it("errText, CONNECTIONS, NETWORK_NAME, STOP/readOnce and asRelease are defined once, in a shared place", () => {
    for (const p of ["components/workspace/release-panel.tsx", "components/workspace/manual-post-tools.tsx", "components/workspace/post-review/preview-section.tsx"]) expect(src(p)).not.toContain("const errText");
    for (const p of ["components/workspace/release-panel.tsx", "components/workspace/post-review/checks-section.tsx", "components/reels/publish-step.tsx"]) expect(src(p)).not.toContain('const CONNECTIONS = "/settings?tab=connections"');
    expect(src("components/shell/notification-item.tsx")).not.toContain("NETWORK_NAME");
    expect(src("components/workspace/release-panel.tsx")).not.toContain("const PROVIDER_NAME");
    expect(src("components/workspace/post-date-field.tsx")).not.toMatch(/const (STOP|readOnce) =/);
    expect(src("components/workspace/content-panels.tsx")).not.toContain("const asRelease");
  });
  it("zonedDayTime is the \"full\" style", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    const z = { brand: "Europe/Paris", viewer: "Europe/Paris" };
    expect(zonedDayTime("2026-12-09T09:00:00Z", "Europe/Paris", now)).toBe(bothTimes("2026-12-09T09:00:00Z", z, "full", { now }));
    expect(zonedDayTime("2027-01-09T09:00:00Z", "Europe/Paris", now)).toBe(bothTimes("2027-01-09T09:00:00Z", z, "full", { now }));
  });
  it("dateText writes the viewer's time as bothTimes does: \"(… your time)\" after the brand's", () => {
    const iso = "2026-12-09T09:00:00Z";
    const yours = bothTimes(iso, { brand: "Europe/Paris", viewer: "Asia/Kolkata" }, "time").match(/\(.* your time\)$/)![0];
    expect(dateText(iso, "Europe/Paris", "Asia/Kolkata").endsWith(`Paris time ${yours}`)).toBe(true);
  });
});

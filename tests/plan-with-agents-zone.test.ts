import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Plan with agents' first day (review L3): until the brand's zone arrives the wizard's tomorrow is the viewer's, which
 * can be the brand's today. The schedule step waits for the zone and a day picked before it is moved up. (The web's
 * tests render without a DOM, so this pins the wiring; the browser re-check exercises it.)
 */
describe("Plan with agents waits for the brand's zone", () => {
  const src = readFileSync(path.resolve(__dirname, "../components/agents/plan-with-agents.tsx"), "utf8");
  it("the schedule step isn't done until the zone is known", () => {
    expect(src).toContain("const zoneReady = times.zone !== undefined;");
    expect(src).toContain("schedule: !!from && zoneReady,");
  });
  it("a first day outside the brand's range (before its tomorrow or past its last day) moves to its tomorrow once the zone lands", () => {
    expect(src).toContain("if (zoneReady && presetStartDay(from, zones.brand) !== from) setFrom(first);");
  });
});

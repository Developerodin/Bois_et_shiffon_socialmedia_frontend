import { describe, expect, it } from "vitest";
import { activeSection } from "@/components/workspace/post-review/section-strip";

/** B2: the strip's current section, from the headings' positions (scroller top 100, band to 340). */
describe("activeSection", () => {
  it("the topmost heading in the top band", () => {
    expect(activeSection([110, 300, 900], 100, 340)).toBe(0);
    expect(activeSection([-400, 150, 320], 100, 340)).toBe(1);
  });
  it("deep inside a long section, no heading in the band: the section whose heading is above (not a stale one)", () => {
    // Brief's heading far above, Checks' above too, Publish's below the band: the person is in Checks.
    expect(activeSection([-2000, -1200, -300, 700], 100, 340)).toBe(2);
  });
  it("after a big jump straight to the end: the last heading above the band", () => {
    expect(activeSection([-3000, -2500, -900, -20], 100, 340)).toBe(3);
  });
  it("nothing reached yet: the first", () => {
    expect(activeSection([400, 900], 100, 340)).toBe(0);
  });
});

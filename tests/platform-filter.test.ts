import { describe, expect, it } from "vitest";
import { cleanSelection, focusAfterRemove, nextActive, platformOptions, platformParams, searchOptions, toggleValue, triggerLabel } from "@/lib/platform-filter";

describe("platform filter logic", () => {
  it("offers only the platforms counted, Unassigned when some are on none, and keeps a chosen one at 0", () => {
    const opts = platformOptions({ platforms: [{ key: "pinterest", count: 4 }, { key: "instagram", count: 9 }], unassigned: 2 }, ["youtube"]);
    expect(opts.map((o) => [o.value, o.label, o.count])).toEqual([["instagram", "Instagram", 9], ["pinterest", "Pinterest", 4], ["youtube", "YouTube", 0], ["unassigned", "Unassigned", 2]]);
    expect(platformOptions({ platforms: [], unassigned: 0 }, []).length).toBe(0);
    expect(platformOptions({ platforms: [{ key: "meta", count: 3 }], unassigned: 0 }, ["meta"]).length).toBe(0);
  });

  it("searches names ignoring case and accents", () => {
    const opts = [{ label: "Instagram" }, { label: "Pinterest" }, { label: "Unassigned" }];
    expect(searchOptions(opts, " PIN").map((o) => o.label)).toEqual(["Pinterest"]);
    expect(searchOptions(opts, "").length).toBe(3);
    expect(searchOptions([{ label: "Café" }], "cafe").length).toBe(1);
  });

  it("toggles in option order and drops unknown values", () => {
    expect(toggleValue(["pinterest"], "instagram")).toEqual(["instagram", "pinterest"]);
    expect(toggleValue(["instagram", "pinterest"], "instagram")).toEqual(["pinterest"]);
    expect(cleanSelection(["unassigned", "meta", 3, "facebook", "facebook"])).toEqual(["facebook", "unassigned"]);
  });

  it("turns a selection into the server's parameters", () => {
    expect(platformParams([])).toEqual([]);
    expect(platformParams(["instagram", "pinterest", "unassigned"])).toEqual([["platforms", "instagram,pinterest"], ["unassigned", "1"]]);
    expect(platformParams(["unassigned"])).toEqual([["unassigned", "1"]]);
  });

  it("moves through the list with wrapping arrows, Home and End", () => {
    expect(nextActive("ArrowDown", -1, 3)).toBe(0);
    expect(nextActive("ArrowDown", 2, 3)).toBe(0);
    expect(nextActive("ArrowUp", 0, 3)).toBe(2);
    expect(nextActive("End", 0, 3)).toBe(2);
    expect(nextActive("Home", 2, 3)).toBe(0);
    expect(nextActive("ArrowDown", -1, 0)).toBe(-1);
    expect(nextActive("a", 1, 3)).toBeNull();
  });

  it("names the trigger and places focus after a chip goes", () => {
    expect(triggerLabel([])).toBe("Platforms");
    expect(triggerLabel(["facebook"])).toBe("Facebook");
    expect(triggerLabel(["instagram", "facebook", "unassigned"])).toBe("Instagram +2");
    expect(focusAfterRemove(0, 3)).toBe(0);
    expect(focusAfterRemove(2, 3)).toBe(1);
    expect(focusAfterRemove(0, 1)).toBe(-1);
  });
});

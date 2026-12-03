import { describe, expect, it } from "vitest";
import { cleanSelection, focusAfterRemove, nextActive, platformOptions, platformParams, popoverPlacement, searchOptions, toggleValue, triggerLabel } from "@/lib/platform-filter";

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

describe("popover placement", () => {
  it("opens under the trigger, right edges lined up, within the margins", () => {
    expect(popoverPlacement({ top: 100, bottom: 132, right: 1000 }, 1400, 900)).toEqual({ left: 712, width: 288, top: 136, maxHeight: 756 });
    // 390 px: as wide as the window allows, kept 8 px in.
    expect(popoverPlacement({ top: 220, bottom: 252, right: 120 }, 390, 844)).toMatchObject({ left: 8, width: 288 });
    expect(popoverPlacement({ top: 0, bottom: 30, right: 300 }, 280, 600)).toMatchObject({ left: 8, width: 264 });
  });
  it("opens above when there is too little room below", () => {
    expect(popoverPlacement({ top: 700, bottom: 732, right: 600 }, 1400, 800)).toEqual({ left: 312, width: 288, bottom: 104, maxHeight: 688 });
  });
});

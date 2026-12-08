import { describe, expect, it } from "vitest";
import { AUTO_LOAD_MAX, autoLoadOn, countText, jumpLabel } from "@/lib/ideas-filter";
import { sentinelInView } from "@/components/workspace/use-load-on-scroll";

describe("load on scroll: when the drawer may load the next page by itself", () => {
  const ready = { hasMore: true, more: "idle" as const, updating: false, settling: false, loaded: 40, failed: false };

  it("loads while more remain, nothing is in flight and fewer than the cap are loaded", () => {
    expect(AUTO_LOAD_MAX).toBe(200);
    expect(autoLoadOn(ready)).toBe(true);
    expect(autoLoadOn({ ...ready, loaded: AUTO_LOAD_MAX - 1 })).toBe(true);
  });

  it("stops at each blocker", () => {
    expect(autoLoadOn({ ...ready, hasMore: false })).toBe(false);
    expect(autoLoadOn({ ...ready, more: "loading" })).toBe(false);
    // After a failed page the button and its error take over until a click succeeds.
    expect(autoLoadOn({ ...ready, more: "failed" })).toBe(false);
    expect(autoLoadOn({ ...ready, updating: true })).toBe(false);
    expect(autoLoadOn({ ...ready, settling: true })).toBe(false);
    expect(autoLoadOn({ ...ready, failed: true })).toBe(false);
    expect(autoLoadOn({ ...ready, loaded: AUTO_LOAD_MAX })).toBe(false);
    expect(autoLoadOn({ ...ready, loaded: AUTO_LOAD_MAX + 20 })).toBe(false);
  });
});

describe("the count and the Jump to top label", () => {
  it("shows the count while more remain and hides it once everything is loaded", () => {
    expect(countText(40, 151, true)).toBe("Showing 40 of 151");
    expect(countText(151, 151, false)).toBeNull();
    expect(countText(0, 0, false)).toBeNull();
  });

  it("labels Jump to top with how many are shown", () => {
    expect(jumpLabel(40, 151)).toBe("40 of 151");
  });
});

describe("sentinelInView", () => {
  const root = { top: 100, bottom: 700, width: 400, height: 600 };
  const at = (top: number, height = 1) => ({ top, bottom: top + height, width: 400, height });

  it("counts the sentinel in view within the margin below the scroller", () => {
    expect(sentinelInView(at(650), root, 600)).toBe(true);
    expect(sentinelInView(at(1299), root, 600)).toBe(true);
    expect(sentinelInView(at(1301), root, 600)).toBe(false);
  });

  it("doesn't count a sentinel above the scroller or with no layout box", () => {
    expect(sentinelInView(at(0), root, 600)).toBe(false);
    expect(sentinelInView({ top: 0, bottom: 0, width: 0, height: 0 }, { top: 0, bottom: 0, width: 0, height: 0 }, 600)).toBe(false);
    expect(sentinelInView({ top: 650, bottom: 650, width: 0, height: 0 }, root, 600)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { groupsOf, viewOf, viewsFor } from "@/lib/report-views";

describe("report views", () => {
  it("groups what a person may open, and drops a group with nothing in it", () => {
    const all = viewsFor({ data: true, sales: true, ads: true });
    expect(all).toEqual(["reports", "website", "search", "google-ads", "ads", "facebook", "instagram", "threads", "posts", "sales"]);
    expect(groupsOf(all).map((g) => g.label)).toEqual(["Google", "Meta", "Posts", "Sales"]);
    const ads = viewsFor({ data: false, sales: false, ads: true });
    expect(groupsOf(ads).map((g) => [g.key, g.views])).toEqual([["google", ["google-ads"]], ["meta", ["ads"]]]);
    expect(viewsFor({ data: false, sales: false, ads: false })).toEqual(["reports"]);
  });

  it("every view an older link names is still there", () => {
    const all = viewsFor({ data: true, sales: true, ads: true });
    for (const tab of ["reports", "search", "posts", "sales", "ads"]) expect(all).toContain(tab);
    expect(viewOf(new URLSearchParams("tab=ads&campaign=GOOGLE.1.2"))).toBe("google-ads");
    expect(viewOf(new URLSearchParams("tab=ads&campaign=META.1.2"))).toBe("ads");
  });
});

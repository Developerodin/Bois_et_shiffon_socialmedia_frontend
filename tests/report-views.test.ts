import { describe, expect, it } from "vitest";
import { adsRedirect, adsViewsFor, GROUPS, groupsOf, HIDDEN_VIEWS, SALES_VIEW_SHOWN, viewOf, viewsFor } from "@/lib/report-views";

describe("report views", () => {
  it("groups what a person may open on Growth reports, and drops a group with nothing in it", () => {
    const all = viewsFor({ data: true, sales: true });
    expect(all).toEqual(["reports", "website", "search", "ai", "facebook", "instagram", "threads"]);
    expect(groupsOf(all).map((g) => [g.label, g.views])).toEqual([["Google", ["website", "search", "ai"]], ["Meta", ["facebook", "instagram", "threads"]]]);
    expect(viewsFor({ data: false, sales: true })).toEqual(["reports"]);
  });

  it("adds Business Profile after AI under Google only with the data and reviews flags", () => {
    const all = viewsFor({ data: true, sales: false, reviews: true });
    expect(groupsOf(all)[0].views).toEqual(["website", "search", "ai", "business-profile"]);
    expect(viewsFor({ data: true, sales: false, reviews: false })).not.toContain("business-profile");
    expect(viewsFor({ data: false, sales: false, reviews: true })).toEqual(["reports"]);
  });

  it("never lists Google Ads, Meta Ads, Posts or Sales on Growth reports", () => {
    for (const has of [{ data: true, sales: true }, { data: false, sales: false }]) {
      for (const v of ["google-ads", "ads", "posts", "sales"]) expect(viewsFor(has)).not.toContain(v);
    }
    expect(GROUPS.flatMap((g) => g.views)).not.toContain("ads");
  });

  it("marks Posts and Sales hidden, so the Overview's Sales link stays off", () => {
    expect(HIDDEN_VIEWS).toEqual(["posts", "sales"]);
    expect(SALES_VIEW_SHOWN).toBe(false);
  });

  it("gives the Performance report Google Ads then Meta Ads, only with ad access", () => {
    expect(adsViewsFor({ ads: true })).toEqual(["google-ads", "ads"]);
    expect(adsViewsFor({ ads: false })).toEqual([]);
  });

  it("an older ads link to a Google campaign still opens Google Ads", () => {
    expect(viewOf(new URLSearchParams("tab=ads&campaign=GOOGLE.1.2"))).toBe("google-ads");
    expect(viewOf(new URLSearchParams("tab=ads&campaign=META.1.2"))).toBe("ads");
  });
});

describe("adsRedirect", () => {
  it("sends an old Growth reports ads link to the Performance report, every other param kept", () => {
    expect(adsRedirect({ tab: "ads", campaign: "META.1.2", from: "2026-12-01", to: "2026-12-10" })).toBe("/ads?tab=ads&campaign=META.1.2&from=2026-12-01&to=2026-12-10");
    expect(adsRedirect({ tab: "google-ads" })).toBe("/ads?tab=google-ads");
    expect(adsRedirect({ tab: "google-ads", campaign: "GOOGLE.1.2", from: "2026-12-01", to: "2026-12-10" })).toBe("/ads?tab=google-ads&campaign=GOOGLE.1.2&from=2026-12-01&to=2026-12-10");
  });

  it("opens Google Ads for an older ?tab=ads link to a Google campaign", () => {
    expect(adsRedirect({ tab: "ads", campaign: "GOOGLE.x.y" })).toBe("/ads?tab=google-ads&campaign=GOOGLE.x.y");
  });

  it("leaves every other Growth reports link alone", () => {
    for (const tab of ["search", "posts", "sales", "website", "reports", undefined]) expect(adsRedirect({ tab })).toBeNull();
    expect(adsRedirect({})).toBeNull();
    expect(adsRedirect({ tab: ["ads", "search"] })).toBe("/ads?tab=ads");
  });
});

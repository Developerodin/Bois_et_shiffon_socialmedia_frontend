import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GoogleAdsPicker, platformSplit } from "@/components/performance/ads-tab";
import type { Connection } from "@/components/settings/api";
import type { AdsSummaryDto, AdsTotals } from "@/shared";

const login = { id: "c1", provider: "GOOGLE_ADS", displayName: "ads@shop.test", status: "ACTIVE" } as Connection;
const picker = (logins: Connection[]) => renderToStaticMarkup(createElement(GoogleAdsPicker, { workspaceId: "w", brandId: "b", logins, onSaved: () => {} }));

describe("Google Ads picker", () => {
  it("without a login: says to connect one first, with the Connections link, and no list", () => {
    const html = picker([]);
    expect(html).toContain("Connect a Google Ads login first.");
    expect(html).toContain('href="/connections"');
    expect(html).not.toContain("google-ads-login");
  });

  it("with logins: the login choice only; the account list, Save and Refresh list wait for a login", () => {
    const html = picker([login]);
    expect(html).toContain('id="google-ads-login"');
    expect(html).toContain(">ads@shop.test</option>");
    expect(html).not.toContain('id="google-ads-account"');
    expect(html).not.toContain("Refresh list");
    expect(html).toContain("The first sync reads the last 180 days.");
  });
});

describe("Ads tab: per-platform totals", () => {
  const t = (spend: string): AdsTotals => ({ currency: "EUR", spend, purchases: 2.5, purchaseValue: "90.00", roas: 3, costPerPurchase: "12.00" });
  const summary = (byPlatform: AdsSummaryDto["byPlatform"]): AdsSummaryDto => ({ totals: [t("150.00")], previous: [], previousRange: { from: "2026-10-01", to: "2026-10-28" }, byPlatform });

  it("split under the combined totals only when two platforms are there", () => {
    const meta = { platform: "META" as const, totals: [t("120.00")], previous: [] };
    const google = { platform: "GOOGLE" as const, totals: [t("30.00")], previous: [] };
    expect(platformSplit(summary([meta, google])).map((b) => b.platform)).toEqual(["META", "GOOGLE"]);
    expect(platformSplit(summary([meta]))).toEqual([]);
    expect(platformSplit(summary([]))).toEqual([]);
  });
});

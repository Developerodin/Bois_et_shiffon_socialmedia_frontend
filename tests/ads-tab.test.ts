import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeNote, GoogleAdsPicker, platformSplit } from "@/components/performance/ads-tab";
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
  const summary = (byPlatform: AdsSummaryDto["byPlatform"]): AdsSummaryDto => ({ totals: [t("150.00")], previous: [], previousRange: { from: "2026-10-01", to: "2026-10-28" }, byPlatform, previousCovered: true });

  it("split under the combined totals only when two platforms are there", () => {
    const meta = { platform: "META" as const, totals: [t("120.00")], previous: [], previousCovered: true };
    const google = { platform: "GOOGLE" as const, totals: [t("30.00")], previous: [], previousCovered: true };
    expect(platformSplit(summary([meta, google])).map((b) => b.platform)).toEqual(["META", "GOOGLE"]);
    expect(platformSplit(summary([meta]))).toEqual([]);
    expect(platformSplit(summary([]))).toEqual([]);
  });
});

describe("Ads tab: no comparison before the synced history (owner)", () => {
  const t = (spend: string): AdsTotals => ({ currency: "EUR", spend, purchases: 2, purchaseValue: "90.00", roas: 3, costPerPurchase: "12.00" });
  const base = { totals: [t("150.00")], previous: [t("100.00")], previousRange: { from: "2026-10-01", to: "2026-10-28" } };
  const meta = (covered: boolean) => ({ platform: "META" as const, totals: [t("120.00")], previous: [t("90.00")], previousCovered: covered });
  const google = (covered: boolean) => ({ platform: "GOOGLE" as const, totals: [t("30.00")], previous: [t("10.00")], previousCovered: covered });

  it("says what it is compared with, why not when nothing is (from the day the ad data covers), and that only some are", () => {
    const synced = { META: { from: "2026-10-15", through: "2026-11-30" }, GOOGLE: { from: "2026-06-01", through: "2026-11-30" } };
    const span = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatRange(new Date("2026-10-01T00:00:00Z"), new Date("2026-10-28T00:00:00Z"));
    expect(beforeNote({ ...base, byPlatform: [meta(true), google(true)], previousCovered: true }, synced)).toBe(`Compared with ${span}.`);
    expect(beforeNote({ ...base, byPlatform: [meta(false), google(false)], previousCovered: false }, synced)).toBe(`Ad data from 15 Oct 2026, so there's no comparison with ${span}.`);
    expect(beforeNote({ ...base, byPlatform: [meta(false), google(false)], previousCovered: false }, { META: null })).toBe(`No comparison: ${span} is before the synced ad history.`);
    expect(beforeNote({ ...base, byPlatform: [meta(true), google(false)], previousCovered: false }, synced)).toContain("aren't compared");
  });
});

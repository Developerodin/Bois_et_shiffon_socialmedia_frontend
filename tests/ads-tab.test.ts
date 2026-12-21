import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeNote } from "@/components/performance/ads-tab";
import { BudgetCell, budgetLabel, deliveryLabel, stateLabel } from "@/components/performance/ads-campaign-table";
import { GoogleAdsPicker } from "@/components/settings/source-pickers";
import type { Connection } from "@/components/settings/api";
import type { AdsCampaignDto, AdsTotals } from "@/shared";

const login = { id: "c1", provider: "GOOGLE_ADS", displayName: "ads@shop.test", status: "ACTIVE" } as Connection;
const picker = (logins: Connection[]) => renderToStaticMarkup(createElement(GoogleAdsPicker, { workspaceId: "w", brandId: "b", logins, onSaved: () => {}, onReconnect: () => {} }));

describe("Google Ads picker", () => {
  it("with logins: the login choice only; the account list, Save and Refresh list wait for a login", () => {
    const html = picker([login]);
    expect(html).toContain('id="google-ads-login"');
    expect(html).toContain(">ads@shop.test</option>");
    expect(html).not.toContain('id="google-ads-account"');
    expect(html).not.toContain("Refresh list");
    expect(html).toContain("The first sync reads the last 180 days.");
  });
});

describe("Ads tab: no comparison before the synced history (owner)", () => {
  const t = (spend: string): AdsTotals => ({ currency: "EUR", spend, purchases: 2, purchaseValue: "90.00", roas: 3, costPerPurchase: "12.00" });
  const base = { totals: [t("150.00")], previous: [t("100.00")], previousRange: { from: "2026-10-01", to: "2026-10-28" } };
  const meta = (covered: boolean) => ({ platform: "META" as const, totals: [t("120.00")], previous: [t("90.00")], previousCovered: covered });

  it("says what it is compared with, why not when nothing is (from the day the ad data covers)", () => {
    const synced = { META: { from: "2026-10-15", through: "2026-11-30" } };
    const span = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatRange(new Date("2026-10-01T00:00:00Z"), new Date("2026-10-28T00:00:00Z"));
    expect(beforeNote({ ...base, byPlatform: [meta(true)], previousCovered: true }, synced)).toBe(`Compared with ${span}.`);
    expect(beforeNote({ ...base, byPlatform: [meta(false)], previousCovered: false }, synced)).toBe(`Ad data from 15 Oct 2026, so there's no comparison with ${span}.`);
    expect(beforeNote({ ...base, byPlatform: [meta(false)], previousCovered: false }, { META: null })).toBe(`No comparison: ${span} is before the synced ad history.`);
    // The history reaches back past it, with days missing in it.
    const gap = { META: { from: "2025-01-01", through: "2026-11-30", skipped: [base.previousRange] } };
    expect(beforeNote({ ...base, byPlatform: [meta(false)], previousCovered: false }, gap)).toBe(`No comparison: Meta didn't give its numbers for some of these days or of ${span}.`);
  });
});

describe("Ads tab: campaign status and budget (owner, 2026-12-08)", () => {
  const c = (budget: AdsCampaignDto["budget"]) => ({ currency: "EUR", budget }) as AdsCampaignDto;
  it("labels each state, a dash before the first campaign read", () => {
    expect(["ACTIVE", "PAUSED", "ENDED", "REMOVED", null].map((s) => stateLabel(s as AdsCampaignDto["status"]))).toEqual(["Active", "Paused", "Ended", "Removed", "—"]);
  });
  it("daily or lifetime in the account currency, empty when set per ad set", () => {
    expect(budgetLabel(c({ amount: "25.00", period: "DAILY", shared: false, currency: "EUR" }))).toMatch(/^€25\.00 \/ day$/);
    expect(budgetLabel(c({ amount: "1000.00", period: "LIFETIME", shared: false, currency: "EUR" }))).toMatch(/^€1,000\.00 lifetime$/);
    expect(budgetLabel(c(null))).toBe("");
  });
  it("a budget in a currency with no euro rate keeps its own: a rupee budget shows ₹ on a row in euros", () => {
    expect(budgetLabel(c({ amount: "2500.00", period: "DAILY", shared: false, currency: "INR" }))).toMatch(/^₹2,500\.00 \/ day$/);
  });
  it("a budget converted to euros (owner 2026-12-14) shows €, the account's amount on hover and to screen readers", () => {
    const b = { amount: "25.00", period: "DAILY" as const, shared: false, currency: "EUR", original: { amount: "2450.00", currency: "INR" } };
    expect(budgetLabel(c(b))).toMatch(/^€25\.00 \/ day$/);
    const html = renderToStaticMarkup(createElement(BudgetCell, { c: c(b) }));
    expect(html).toMatch(/title="₹2,450\.00 \/ day in the ad account’s currency"/);
    expect(html).toMatch(/<span class="sr-only"> \(₹2,450\.00 \/ day in the ad account’s currency\)<\/span>/);
    expect(renderToStaticMarkup(createElement(BudgetCell, { c: c({ ...b, currency: "INR", amount: "2450.00", original: undefined }) }))).not.toMatch(/title=|sr-only/);
  });
  it("a Google shared budget says so", () => {
    expect(budgetLabel(c({ amount: "40.50", period: "DAILY", shared: true, currency: "EUR" }))).toMatch(/^€40\.50 \/ day \(shared\)$/);
  });
  it("Google's delivery status is always named, Eligible included; Meta campaigns and unread ones have none (owner, 2026-12-09)", () => {
    const all = ["ELIGIBLE", "LIMITED", "LEARNING", "PENDING", "NOT_ELIGIBLE", "MISCONFIGURED", "PAUSED", "ENDED", "REMOVED", "UNKNOWN", null] as const;
    expect(all.map((deliveryStatus) => deliveryLabel({ deliveryStatus }))).toEqual([
      "Delivery: Eligible", "Delivery: Limited", "Delivery: Learning", "Delivery: Pending", "Delivery: Not eligible", "Delivery: Misconfigured",
      "Delivery: Paused", "Delivery: Ended", "Delivery: Removed", "Delivery: Unknown", "",
    ]);
  });
});

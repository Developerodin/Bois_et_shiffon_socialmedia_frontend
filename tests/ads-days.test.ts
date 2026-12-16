import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { campaignParam, closeHow, partialShort, purchasesFormat, syncedFrom, tableRows, firstSyncRunning, notSyncedFor, parseCampaignParam, partialNote, pickCurrency, syncLines, withoutCampaign } from "@/components/performance/ads-days";
import { DaysTable } from "@/components/performance/ads-days-view";
import type { AdsDaysCurrency, AdsDaysDto, AdsFigures, AdsGridDay, DataSourceDto } from "@/shared";

const fig = (spend: string, roas: number | null = 2): AdsFigures => ({
  currency: "EUR", spend, purchases: 1, purchaseValue: "20.00", roas, costPerPurchase: "10.00", impressions: 1000, clicks: 12, ctr: 0.012, cpc: "0.83", cpm: "10.00",
});
const day = (d: string, state: AdsGridDay["state"], spend: string | null, missing: AdsGridDay["missing"] = []): AdsGridDay => ({
  day: d, state, missing, figures: spend === null ? null : fig(spend),
});
const eur = (days: AdsGridDay[], weeks?: AdsDaysCurrency["weeks"]): AdsDaysCurrency => ({ currency: "EUR", totals: fig("30.00"), days, ...(weeks ? { weeks } : {}) });

describe("?campaign= (owner B5)", () => {
  it("reads PLATFORM.account.campaign with each part checked; anything else is null", () => {
    expect(parseCampaignParam("META.act_123.456")).toEqual({ platform: "META", accountId: "act_123", campaignId: "456" });
    expect(campaignParam({ platform: "GOOGLE", accountId: "1234567890", campaignId: "99" })).toBe("GOOGLE.1234567890.99");
    for (const bad of [null, "", "META.act_1", "TIKTOK.a.b", "META.act 1.2", "META.a.b.c", `META.a.${"x".repeat(65)}`, "META.<script>.1"]) expect(parseCampaignParam(bad), String(bad)).toBeNull();
  });
});

describe("a stalled platform is not 'no spend' (review L1)", () => {
  it("not synced for the range when its first sync runs, its sync stopped before the range, or its history starts after it", () => {
    const DAY8 = { from: "2026-11-08", to: "2026-11-30" };
    expect(notSyncedFor(null, DAY8)).toBe(true);
    expect(notSyncedFor({ from: "2026-06-01", through: "2026-11-07" }, DAY8)).toBe(true);
    expect(notSyncedFor({ from: "2026-06-01", through: "2026-11-08" }, DAY8)).toBe(false);
    expect(notSyncedFor(undefined, DAY8)).toBe(false);
    // Before the first day held: never read, so not a range without spend. One day held is enough to say so.
    const held = { from: "2026-06-01", through: "2026-11-30" };
    expect(notSyncedFor(held, { from: "2026-05-01", to: "2026-05-31" })).toBe(true);
    expect(notSyncedFor(held, { from: "2026-05-01", to: "2026-06-01" })).toBe(false);
  });
});

describe("closing the campaign panel (review W1)", () => {
  const base = "https://app.test/performance?tab=ads&from=2026-11-08&to=2026-12-07";
  it("goes Back only when this page pushed the entry and nothing but ?campaign= changed since", () => {
    const pushed = withoutCampaign(`${base}&campaign=META.a.b`);
    expect(pushed).toBe(base);
    expect(closeHow(pushed, `${base}&campaign=META.a.b`)).toBe("back");
    expect(closeHow(pushed, `${base}&campaign=GOOGLE.1.2`)).toBe("back"); // another campaign: replaced in place, same base
  });
  it("removes the param in place after a range change, or when the panel came from a link", () => {
    const pushed = withoutCampaign(base);
    expect(closeHow(pushed, "https://app.test/performance?tab=ads&from=2025-12-08&to=2026-12-07&campaign=META.a.b")).toBe("replace");
    expect(closeHow(null, `${base}&campaign=META.a.b`)).toBe("replace");
  });
});

describe("day grid helpers", () => {
  it("partial note names the missing platforms; the most spent currency first unless one is picked", () => {
    expect(partialNote(["GOOGLE"])).toBe("Partial: Google Ads not all synced");
    expect(partialNote(["META", "GOOGLE"])).toBe("Partial: Meta Ads and Google Ads not all synced");
    // R2: a euro day with amounts left in their own currency for want of a rate (reason no_rate).
    expect(partialNote([], "no_rate")).toBe("Partial: some amounts have no euro rate, so they're in their own currency");
    expect(partialNote(["GOOGLE"], "no_rate")).toBe("Partial: Google Ads not all synced; some amounts have no euro rate, so they're in their own currency");
    expect(partialShort({ state: "partial", missing: [], reason: "no_rate" })).toBe("no euro rate");
    expect(partialShort({ state: "partial", missing: ["GOOGLE"], reason: "no_rate" })).toBe("not all synced, no euro rate");
    const dto: AdsDaysDto = { currencies: [eur([]), { ...eur([]), currency: "USD" }], synced: {} };
    expect(pickCurrency(dto, null)?.currency).toBe("EUR");
    expect(pickCurrency(dto, "USD")?.currency).toBe("USD");
    expect(pickCurrency(dto, "GBP")?.currency).toBe("EUR");
    expect(pickCurrency({ currencies: [], synced: {} }, null)).toBeNull();
  });

  it("sync lines: first sync, history still reading, synced short of the range; nothing when every platform covers it", () => {
    const range = { from: "2026-11-01", to: "2026-11-30" };
    const src = (kind: "META_ADS" | "GOOGLE_ADS", backfill: boolean) => ({ kind, sync: backfill ? { state: "running", since: null, backfill: true } : null }) as unknown as DataSourceDto;
    expect(syncLines({ META: { from: "2026-06-01", through: "2026-11-30" } }, range, [])).toEqual([]);
    expect(syncLines({ META: { from: "2026-06-01", through: "2026-11-27" }, GOOGLE: null }, range, [src("META_ADS", false)])).toEqual([
      expect.stringMatching(/^Meta Ads synced through 27 Nov\.$/),
      "Google Ads: reading the account's history. Its days show once the first sync is done.",
    ]);
    expect(syncLines({ META: { from: "2026-06-01", through: "2026-08-10" } }, range, [src("META_ADS", true)])).toEqual([expect.stringMatching(/^Meta Ads: reading the account's history, through 10 Aug so far\.$/)]);
    expect(firstSyncRunning({ META: null })).toBe(true);
    expect(firstSyncRunning({ META: { from: "2026-06-01", through: "2026-11-27" } })).toBe(false);
  });
});

describe("Days table", () => {
  it("the table: synced days only, newest first, partial ones noted, CTR as a percent", () => {
    const html = renderToStaticMarkup(createElement(DaysTable, { c: eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "partial", "4.00", ["GOOGLE"]), day("2026-11-03", "unsynced", null, ["META", "GOOGLE"])]) }));
    expect(html.indexOf("2 Nov")).toBeLessThan(html.indexOf("1 Nov"));
    expect(html).not.toContain("3 Nov");
    // One line: the tag and a short reason; the full sentence in its title (M4).
    expect(html).toContain(">Partial</span>not all synced</span>");
    expect(html).toContain('title="Partial: Google Ads not all synced"');
    expect(html).toContain('role="region" aria-label="Days table, scrolls" tabindex="0"');
    expect(html).toContain("Amounts in EUR");
    expect(html.indexOf(">Orders<")).toBeGreaterThan(0);
    expect(html.indexOf(">Orders<")).toBeLessThan(html.indexOf(">Cost<"));
    expect(html.indexOf(">ROAS<")).toBeLessThan(html.indexOf(">CTR<"));
    expect(html).toContain("1.20%");
  });
});

describe("the Days table in weekly mode, and its helpers (UX review)", () => {
  it("shows weeks, newest first, when the chart draws weeks; a cut or partial week is marked", () => {
    const weeks = [{ ...day("2026-11-30", "full", "5.00"), days: 7 }, { ...day("2026-12-07", "partial", "1.00", ["GOOGLE"]), days: 1 }];
    expect(tableRows(eur([day("2026-12-07", "full", "1.00")], weeks)).map((d) => d.day)).toEqual(["2026-12-07", "2026-11-30"]);
    expect(partialShort(weeks[1])).toBe("1 day, not all synced");
    expect(partialShort(weeks[0])).toBeNull();
    const html = renderToStaticMarkup(createElement(DaysTable, { c: eur([day("2026-12-07", "full", "1.00")], weeks) }));
    expect(html).toContain("Monday-to-Sunday weeks, sorted by week, newest first");
    expect(html).toMatch(/>Week<span aria-hidden="true"[^>]*>▾<\/span><\/button><\/th>/);
    expect(html).toContain("Week of ");
  });

  it("purchases: one decimal on every row once any is fractional", () => {
    expect([6, 7.4].map(purchasesFormat([6, 7.4]))).toEqual(["6.0", "7.4"]);
    expect([6, 7].map(purchasesFormat([6, 7]))).toEqual(["6", "7"]);
  });

  it("Data from is the earliest window", () => {
    expect(syncedFrom({ META: { from: "2026-06-01", through: "x" }, GOOGLE: { from: "2026-05-01", through: "x" } })).toBe("2026-05-01");
    expect(syncedFrom({ META: null })).toBeNull();
  });
});

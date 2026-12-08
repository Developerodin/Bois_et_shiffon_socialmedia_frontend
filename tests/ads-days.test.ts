import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DayPair, docked, roasRuns, spoken, tickLabel, tipLeft, xTickIndexes } from "@/components/data/day-pair";
import { campaignParam, chartPoints, chartTitle, closeHow, partialShort, purchasesFormat, syncedFrom, tableRows, firstSyncRunning, notSyncedFor, parseCampaignParam, partialNote, pickCurrency, syncLines, withoutCampaign } from "@/components/performance/ads-days";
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
  it("not synced for the range when its first sync runs or its sync stopped before the range's first day", () => {
    expect(notSyncedFor(null, "2026-11-08")).toBe(true);
    expect(notSyncedFor({ from: "2026-06-01", through: "2026-11-07" }, "2026-11-08")).toBe(true);
    expect(notSyncedFor({ from: "2026-06-01", through: "2026-11-08" }, "2026-11-08")).toBe(false);
    expect(notSyncedFor(undefined, "2026-11-08")).toBe(false);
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
  it("chart points: days, or weeks when the server sent them; unsynced has no value", () => {
    const c = eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "unsynced", null, ["META"])]);
    expect(chartPoints(c).map((p) => [p.day, p.spend, p.roas])).toEqual([["2026-11-01", 10, 2], ["2026-11-02", null, null]]);
    const weekly = eur(c.days, [{ ...day("2026-10-26", "partial", "10.00", ["GOOGLE"]), days: 7 }]);
    expect(chartPoints(weekly)).toEqual([{ day: "2026-10-26", days: 7, state: "partial", missing: ["GOOGLE"], spend: 10, roas: 2 }]);
  });

  it("partial note names the missing platforms; the most spent currency first unless one is picked", () => {
    expect(partialNote(["GOOGLE"])).toBe("Partial: Google Ads not synced");
    expect(partialNote(["META", "GOOGLE"])).toBe("Partial: Meta Ads and Google Ads not synced");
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

describe("Days table and the spend and ROAS pair", () => {
  it("the table: synced days only, newest first, partial ones noted, CTR as a percent", () => {
    const html = renderToStaticMarkup(createElement(DaysTable, { c: eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "partial", "4.00", ["GOOGLE"]), day("2026-11-03", "unsynced", null, ["META", "GOOGLE"])]) }));
    expect(html.indexOf("2 Nov")).toBeLessThan(html.indexOf("1 Nov"));
    expect(html).not.toContain("3 Nov");
    // One line: the tag and a short reason; the full sentence in its title (M4).
    expect(html).toContain(">Partial</span>No Google Ads</span>");
    expect(html).toContain('title="Partial: Google Ads not synced"');
    expect(html).toContain('role="region" aria-label="Days table, scrolls" tabindex="0"');
    expect(html).toContain("Amounts in EUR");
    expect(html.indexOf(">Spend<")).toBeLessThan(html.indexOf(">ROAS<"));
    expect(html.indexOf(">ROAS<")).toBeLessThan(html.indexOf(">CTR<"));
    expect(html).toContain("1.20%");
  });

  it("the pair: one bar per day with spend, none for an unsynced day; a lighter partial bar is explained; no two y-scales on one plot", () => {
    const points = chartPoints(eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "partial", "4.00", ["GOOGLE"]), day("2026-11-03", "unsynced", null, ["META"])]));
    const html = renderToStaticMarkup(createElement(DayPair, { points, currency: "EUR", weekly: false, title: "Spend and ROAS" }));
    expect(html.match(/<path d="M/g)?.length).toBe(2 + 1); // two bars and one ROAS line, on one measured canvas
    expect(html).toContain('opacity="0.6"');
    expect(html).toContain("Partial day: a platform not synced yet");
    expect(html).toContain(">€10<"); // currency y-ticks
    expect(html).toContain(">2×<"); // ROAS ticks as ×
    expect(html).toContain('role="group"');
    expect(renderToStaticMarkup(createElement(DayPair, { points: [{ ...points[2] }], currency: "EUR", weekly: false, title: "x" }))).toContain("No synced days in these dates yet.");
  });
});

describe("the pair's readout, ticks and line (UX review)", () => {
  it("floats beside the crosshair, never on it or over the y-ticks; docks on a plot too narrow for a card on either side", () => {
    // L 60, plot 600 wide, canvas 668: left 55 % → right of the crosshair; else left of it.
    expect(tipLeft(100, 60, 600, 668)).toBe(112);
    expect(tipLeft(500, 60, 600, 668)).toBe(500 - 12 - 192);
    expect(tipLeft(300, 60, 600, 668)).toBe(312);
    expect(tipLeft(400, 60, 600, 668)).toBe(196);
    expect(tipLeft(240, 200, 300, 520)).toBeGreaterThanOrEqual(200); // clamped to the plot's left edge
    expect(docked(250)).toBe(true); // a phone's plot
    expect(docked(440)).toBe(false); // the campaign panel's
    expect(docked(380)).toBe(true);
  });

  it("names the year on the ticks only when the points span two calendar years", () => {
    expect(tickLabel("2025-12-08", true, true)).toMatch(/Dec.*2025/);
    expect(tickLabel("2025-12-08", false, true)).toMatch(/8 Dec 2025|Dec 8, 2025/);
    expect(tickLabel("2026-06-08", true, false)).not.toMatch(/2026/);
  });

  it("ticks each Monday on a wide daily canvas, first / middle / last otherwise", () => {
    const pts = chartPoints(eur(Array.from({ length: 30 }, (_, i) => day(`2026-11-${String(i + 1).padStart(2, "0")}`, "full", "1.00"))));
    expect(xTickIndexes(pts, 960, 880, false).map((i) => pts[i].day)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(xTickIndexes(pts, 520, 440, false)).toEqual([0, 14, 29]);
    expect(xTickIndexes(pts, 360, 280, false)).toEqual([0, 29]);
  });

  it("the ROAS line is lighter between points where either end is partial, broken where there is no ROAS", () => {
    const pts = chartPoints(eur([day("2026-11-01", "full", "10.00"), day("2026-11-02", "full", "10.00"), day("2026-11-03", "partial", "4.00", ["GOOGLE"]), day("2026-11-04", "unsynced", null, ["META"]), day("2026-11-05", "full", "10.00")]));
    expect(roasRuns(pts)).toEqual([{ idx: [0, 1], dim: false }, { idx: [1, 2], dim: true }, { idx: [4], dim: false }]);
    // A cut week is partial too.
    const weeks = chartPoints(eur([], [{ ...day("2026-11-30", "full", "5.00"), days: 7 }, { ...day("2026-12-07", "full", "1.00"), days: 1 }]));
    expect(roasRuns(weeks)).toEqual([{ idx: [0, 1], dim: true }]);
  });

  it("the readout names the weekday, and whose ROAS a partial day's is", () => {
    const [p] = chartPoints(eur([day("2026-11-22", "partial", "4.00", ["GOOGLE"])]));
    expect(spoken(p, "EUR", false)).toMatch(/^Sun,? 22 Nov: spend €4.00, ROAS \(Meta only\) 2.00×\. Partial: Google Ads not synced\.$/);
  });

  it("a weekly chart's key names cut weeks", () => {
    const html = renderToStaticMarkup(createElement(DayPair, { points: chartPoints(eur([], [{ ...day("2026-11-30", "full", "5.00"), days: 7 }, { ...day("2026-12-07", "full", "1.00"), days: 1 }])), currency: "EUR", weekly: true, title: "x", dataFrom: "2026-06-01" }));
    expect(html).toContain("Partial week: not all 7 days in range, or a platform not synced yet");
    expect(html).not.toContain("Synced from"); // the history starts before the points
  });
});

describe("the Days table in weekly mode, and its helpers (UX review)", () => {
  it("shows weeks, newest first, when the chart draws weeks; a cut or partial week is marked", () => {
    const weeks = [{ ...day("2026-11-30", "full", "5.00"), days: 7 }, { ...day("2026-12-07", "partial", "1.00", ["GOOGLE"]), days: 1 }];
    expect(tableRows(eur([day("2026-12-07", "full", "1.00")], weeks)).map((d) => d.day)).toEqual(["2026-12-07", "2026-11-30"]);
    expect(partialShort(weeks[1])).toBe("1 day, No Google Ads");
    expect(partialShort(weeks[0])).toBeNull();
    const html = renderToStaticMarkup(createElement(DaysTable, { c: eur([day("2026-12-07", "full", "1.00")], weeks) }));
    expect(html).toContain("Monday-to-Sunday weeks, newest first");
    expect(html).toContain(">Week</th>");
    expect(html).toContain("Week of ");
  });

  it("purchases: one decimal on every row once any is fractional", () => {
    expect([6, 7.4].map(purchasesFormat([6, 7.4]))).toEqual(["6.0", "7.4"]);
    expect([6, 7].map(purchasesFormat([6, 7]))).toEqual(["6", "7"]);
  });

  it("the chart's title says whose figures while one platform reads its history; Synced from is the earliest window", () => {
    const days = (synced: AdsDaysDto["synced"]): AdsDaysDto => ({ currencies: [eur([])], synced });
    expect(chartTitle(days({ META: { from: "2026-06-01", through: "2026-12-07" }, GOOGLE: null }), false)).toBe("Spend and ROAS per day, Meta Ads only while Google Ads reads its history");
    expect(chartTitle(days({ META: { from: "2026-06-01", through: "2026-12-07" }, GOOGLE: { from: "2026-07-01", through: "2026-12-07" } }), true)).toBe("Spend and ROAS per week, Meta and Google added");
    expect(syncedFrom({ META: { from: "2026-06-01", through: "x" }, GOOGLE: { from: "2026-05-01", through: "x" } })).toBe("2026-05-01");
    expect(syncedFrom({ META: null })).toBeNull();
  });
});

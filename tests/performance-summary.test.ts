import { describe, expect, it } from "vitest";
import { adLinks, adSourcesOf, adsCounted, adsHref, adsThrough, adsView, salesView } from "@/lib/performance-summary";
import { timeAgo } from "@/lib/time";
import type { AccountProblemId, AdsSummaryDto, AdsTotals, DataSourceDto, SalesCurrency, SalesSummaryDto } from "@/shared";

const now = Date.parse("2026-11-27T12:00:00Z");
const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();

const source = (p: Partial<DataSourceDto> = {}): DataSourceDto => ({
  id: "s",
  kind: "META_ADS",
  status: "ACTIVE",
  lastResult: { at: hoursAgo(3), okAt: hoursAgo(3), reason: null, count: 1, error: null },
  sync: null,
  syncedThrough: "2026-11-26",
  reportsInZone: null,
  ...p,
});
const totals = (p: Partial<AdsTotals>): AdsTotals => ({ currency: "EUR", spend: "120.00", purchases: 3, purchaseValue: "360.00", roas: 3, costPerPurchase: "40.00", ...p });
const ads = (t: AdsTotals[]): AdsSummaryDto => ({ totals: t, previous: [], previousRange: { from: "2026-10-03", to: "2026-10-30" }, byPlatform: [], previousCovered: true });
const zero = { orders: 0, gross: "0", discounts: "0", netSales: "0", total: "0", refunded: "0" };
const currency = (p: Partial<SalesCurrency> & { orders?: number }): SalesCurrency => ({
  currency: "EUR",
  totals: { ...zero, orders: p.orders ?? 4, netSales: "400.00" },
  previous: zero,
  days: [],
  netExVat: "333.33",
  exVatFrom: null,
  exVatMissing: 0,
  ...p,
});
const sales = (c: SalesCurrency[]): SalesSummaryDto => ({ currencies: c, unread: [], comparable: true });

it("the ad figures link to each platform in use", () => {
  const google = source({ kind: "GOOGLE_ADS" });
  expect(adLinks([source(), google]).map((l) => l.tab)).toEqual(["ads", "google-ads"]);
  expect(adLinks([source({ status: "OFF" }), google]).map((l) => l.tab)).toEqual(["google-ads"]);
  expect(adLinks([]).map((l) => l.tab)).toEqual(["ads"]);
});

it("an account in its first sync is left out of the ad figures while another is read in full", () => {
  const google = (syncedThrough: string | null, over = {}) => source({ kind: "GOOGLE_ADS", syncedThrough, ...over });
  const part = google("2026-07-20", { firstSync: true });
  expect(adsCounted([source(), part])).toEqual({ through: "2026-11-26", platform: "META", note: "Google Ads is still being read, so it isn't counted yet" });
  expect(adsCounted([source(), google(null)])).toMatchObject({ through: "2026-11-26", platform: "META" });
  expect(adsCounted([part])).toEqual({ through: "2026-07-20", platform: null, note: "Google Ads is still being read" });
  // Refilling a later gap isn't a first sync: both to the last day both have.
  expect(adsCounted([source(), google("2026-11-20")])).toEqual({ through: "2026-11-20", platform: null, note: null });
});

it("a first sync that has stopped isn't said to be still being read", () => {
  const google = (over: Partial<DataSourceDto> = {}) => source({ kind: "GOOGLE_ADS", syncedThrough: "2026-07-20", firstSync: true, ...over });
  const last = (reason: "failed" | "reconnect" | "permission" | "partial" | "rate_limited") => ({ at: hoursAgo(1), okAt: hoursAgo(26), reason, count: 0, error: "x" });
  const run = (state: "queued" | "running") => ({ state, since: null, backfill: true });
  const note = (...s: DataSourceDto[]) => adsCounted(s).note;
  for (const reason of ["failed", "reconnect", "permission"] as const) expect(note(source(), google({ lastResult: last(reason) }))).toBe("Google Ads hasn't been read in full, so it isn't counted yet");
  expect(note(source(), google({ lastResult: last("failed"), sync: run("queued") }))).toContain("hasn't been read in full");
  expect(note(source(), google({ disconnected: true }))).toContain("hasn't been read in full");
  // Tried again now, or going on by itself after a pause: it is being read.
  expect(note(source(), google({ lastResult: last("failed"), sync: run("running") }))).toContain("still being read");
  for (const reason of ["partial", "rate_limited"] as const) expect(note(source(), google({ lastResult: last(reason) }))).toContain("still being read");
  // Two accounts of a platform, one of them going on; and two platforms, each in its own words.
  expect(note(source(), google({ lastResult: last("failed") }), google())).toContain("still being read");
  expect(note(google(), source({ syncedThrough: null, lastResult: last("failed") }))).toBe("Google Ads is still being read · Meta Ads hasn't been read in full");
});

it("ad ranges end on the last day every account has synced; a first sync or a switched-off account doesn't count", () => {
  const google = (syncedThrough: string | null, over = {}) => source({ kind: "GOOGLE_ADS", syncedThrough, ...over });
  expect(adsThrough([source(), google("2026-11-24")])).toBe("2026-11-24");
  expect(adsThrough([source(), google(null)])).toBe("2026-11-26");
  expect(adsThrough([source(), google("2026-06-01", { status: "OFF" })])).toBe("2026-11-26");
  expect(adsThrough([google(null)])).toBeNull();
});

describe("adsView", () => {
  it("is 'none' with no account, or only switched-off ones", () => {
    expect(adsView([], null, now)).toEqual({ kind: "none" });
    expect(adsView([source({ status: "OFF" })], null, now)).toEqual({ kind: "none" });
  });

  it("waits, with no figures, until a first sync succeeds", () => {
    expect(adsView([source({ lastResult: null })], null, now)).toEqual({ kind: "waiting", text: "Not synced yet" });
    expect(adsView([source({ lastResult: null, sync: { state: "running", since: null, backfill: false } })], null, now)).toEqual({ kind: "waiting", text: "Syncing for the first time" });
    // A failed first run has no okAt either: still no figures.
    expect(adsView([source({ lastResult: { at: hoursAgo(1), okAt: null, reason: "failed", count: 0, error: "x" } })], null, now).kind).toBe("waiting");
  });

  it("is 'empty' after a sync with no spend, never a zero", () => {
    expect(adsView([source()], ads([]), now)).toEqual({ kind: "empty", status: `Updated ${timeAgo(hoursAgo(3), now)}` });
    expect(adsView([source()], ads([totals({ spend: "0.00", roas: null })]), now).kind).toBe("empty");
  });

  it("gives spend and ROAS per currency, null ROAS kept for '—'", () => {
    const v = adsView([source()], ads([totals({}), totals({ currency: "INR", spend: "5000.00", roas: null })]), now);
    expect(v).toEqual({
      kind: "numbers",
      status: `Updated ${timeAgo(hoursAgo(3), now)}`,
      items: [{ currency: "EUR", spend: "120.00", roas: 3 }, { currency: "INR", spend: "5000.00", roas: null }],
    });
  });

  it("says when the last run failed, the oldest success, and accounts not synced yet", () => {
    const failed = source({ id: "a", lastResult: { at: hoursAgo(1), okAt: hoursAgo(26), reason: "failed", count: 0, error: "x" } });
    const fresh = source({ id: "b" });
    const never = source({ id: "c", lastResult: null });
    const v = adsView([failed, fresh, never], ads([totals({})]), now);
    expect(v.kind === "numbers" && v.status).toBe(`Updated ${timeAgo(hoursAgo(26), now)} · Last sync failed · 1 account not synced yet`);
    expect(adsView([source({ status: "ERROR", lastResult: { at: hoursAgo(1), okAt: hoursAgo(5), reason: "reconnect", count: 0, error: "x" } })], ads([]), now)).toEqual({
      kind: "empty",
      status: `Updated ${timeAgo(hoursAgo(5), now)} · Needs reconnecting`,
    });
  });
});

it.each([
  ["permission", "meta-permission", "Needs reconnecting"],
  ["permission", "meta-payment-due", "Needs attention"],
  ["permission", "ours", "Last sync failed"],
  ["partial", "ours", "Some days still loading"],
  ["partial", "account-skipped", "Needs reconnecting"],
  ["rate_limited", "google-ads-allowance", "Some days still loading"],
  ["failed", "provider-down", "Last sync failed"],
  ["permission", "new-one", "Needs reconnecting"],
] as const)("a failed source (%s) whose cause is %s: %s", (reason, cause, words) => {
  const failed = source({ lastResult: { at: hoursAgo(1), okAt: hoursAgo(5), reason, cause: cause as AccountProblemId, count: 0, error: "x" } });
  expect(adsView([failed], ads([]), now)).toEqual({ kind: "empty", status: `Updated ${timeAgo(hoursAgo(5), now)} · ${words}` });
});

it("a disconnected account's old cause doesn't count", () => {
  const gone = source({ disconnected: true, lastResult: { at: hoursAgo(1), okAt: hoursAgo(5), reason: "permission", cause: "meta-payment-due", count: 0, error: "x" } });
  expect(adsView([gone], ads([]), now)).toMatchObject({ status: `Updated ${timeAgo(hoursAgo(5), now)} · Needs reconnecting` });
});

describe("salesView", () => {
  const shop = source({ kind: "SHOPIFY_ORDERS" });

  it("is 'none' when orders aren't turned on", () => {
    expect(salesView(undefined, null, now)).toEqual({ kind: "none" });
  });

  it("leaves out a currency with orders only in the previous period", () => {
    expect(salesView(shop, sales([currency({ orders: 0 })]), now).kind).toBe("empty");
    expect(salesView(shop, sales([]), now).kind).toBe("empty");
  });

  it("gives net sales without VAT and orders, keeping a missing ex-VAT figure as null", () => {
    const v = salesView(shop, sales([currency({}), currency({ currency: "USD", orders: 2, netExVat: null, exVatMissing: 1 })]), now);
    expect(v.kind === "numbers" && v.items).toEqual([
      { currency: "EUR", netExVat: "333.33", exVatFrom: null, exVatMissing: 0, orders: 4 },
      { currency: "USD", netExVat: null, exVatFrom: null, exVatMissing: 1, orders: 2 },
    ]);
  });
});

describe("the Overview's ads tile reads every ad account", () => {
  it("Meta and Google Ads sources both count; other kinds don't; a Google-only brand shows its figures", () => {
    const meta = source({ id: "m" });
    const google = source({ id: "g", kind: "GOOGLE_ADS" });
    const shop = source({ id: "s", kind: "SHOPIFY_ORDERS" });
    expect(adSourcesOf([meta, shop, google]).map((s) => s.id)).toEqual(["m", "g"]);
    const view = adsView(adSourcesOf([shop, google]), ads([totals({ spend: "30.00", roas: 2 })]), now);
    expect(view).toMatchObject({ kind: "numbers", items: [{ currency: "EUR", spend: "30.00", roas: 2 }] });
  });
});

it("links the Overview's ad figures to the Performance report on the same days", () => {
  expect(adsHref("ads", "2026-11-01", "2026-11-28")).toBe("/ads?tab=ads&from=2026-11-01&to=2026-11-28");
  expect(adsHref("google-ads", "2026-11-01", "2026-11-28")).toBe("/ads?tab=google-ads&from=2026-11-01&to=2026-11-28");
});

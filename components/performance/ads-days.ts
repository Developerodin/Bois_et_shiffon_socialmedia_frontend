import { rangeLabel } from "@/components/data/date-range";
import { headlineMoney } from "@/components/data/shared";
import { averageMoney, COUNT, moneyFormat, percentFormat, PURCHASES, TIMES, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import type { LiveFix } from "@/components/settings/shared";
import { AD_WORDS } from "@/shared";
import { roas } from "@/lib/performance-summary";
import { AD_BUDGET_PLATFORMS, AD_ID, AD_PLATFORMS, purchasesShown, type AdBudgetPlatform, type AdsDaysCurrency, type AdsDaysDto, type AdsFigures, type AdsGridDay, type DataSourceDto, type DateRange } from "@/shared";

/** One campaign as ads/days and `?campaign=` name it. */
export type CampaignRef = { platform: AdBudgetPlatform; accountId: string; campaignId: string };

/**
 * `?campaign=<PLATFORM>.<accountId>.<campaignId>` on the Performance page (owner B5). Each part is checked (a shown
 * platform's name, ids of letters, digits, _ or -); anything else is null, and the page drops it from the URL. The
 * title never comes from here: the panel names the campaign from the loaded list.
 */
export function parseCampaignParam(raw: string | null): CampaignRef | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [platform, accountId, campaignId] = parts;
  if (!AD_BUDGET_PLATFORMS.includes(platform as AdBudgetPlatform) || !AD_ID.test(accountId) || !AD_ID.test(campaignId)) return null;
  return { platform: platform as AdBudgetPlatform, accountId, campaignId };
}
export const campaignParam = (c: CampaignRef) => `${c.platform}.${c.accountId}.${c.campaignId}`;
/** How a campaign's live reads offer to fix its account (LoadError's `problem`); Ads Manager opens on that account. */
export const campaignFix = (c: CampaignRef, canManage: boolean): LiveFix =>
  c.platform === "META" ? { canManage, pick: "META_ADS", adAccount: async () => c.accountId } : { canManage, pick: "GOOGLE_ADS" };
export const campaignQuery = (c: CampaignRef) =>
  `platform=${c.platform}&accountId=${encodeURIComponent(c.accountId)}&campaignId=${encodeURIComponent(c.campaignId)}`;

/**
 * "Partial: Google Ads not all synced" for a day or week some platforms haven't read, or not all of (owner N3); with
 * `reason` "no_rate" (R2) also that some amounts had no euro rate and sit in their own currency's view.
 */
export const partialNote = (missing: AdBudgetPlatform[], reason?: AdsGridDay["reason"]) =>
  `Partial: ${[
    ...(missing.length ? [`${missing.map((p) => AD_PLATFORMS[p].label).join(" and ")} not all synced`] : []),
    ...(reason === "no_rate" ? ["some amounts have no euro rate, so they're in their own currency"] : []),
  ].join("; ")}`;

/** What lighter ink means under a chart of ad days or weeks: the tab's and the campaign panel's. */
export const partialKey = (weekly: boolean) => (weekly ? "Lighter: a week not all in range, or not all synced" : "Lighter: a day not all synced");

/**
 * The campaign chart's `partialName` (DayStack): on a day some platform hasn't synced, its ROAS is only the synced
 * platforms', "ROAS (Meta only)". Other series and full days keep their label.
 */
export function roasPartialName(c: AdsDaysCurrency): (seriesKey: string, dayIndex: number) => string | null {
  const list: AdsGridDay[] = c.weeks ?? c.days;
  return (key, i) => {
    const missing = list[i]?.missing ?? [];
    const only = AD_BUDGET_PLATFORMS.filter((x) => !missing.includes(x));
    return key === "roas" && missing.length && only.length ? `ROAS (${only.map((x) => AD_PLATFORMS[x].label.replace(/ Ads$/, "")).join(" and ")} only)` : null;
  };
}

/** DayStack's short reason for one point of `c` (its days, or its weeks): partialShort's "not all synced", "3 days". */
export function adsShortReason(c: AdsDaysCurrency): (dayIndex: number) => string | null {
  const list: (AdsGridDay & { days?: number })[] = c.weeks ?? c.days;
  return (i) => (list[i] ? partialShort(list[i]) : null);
}

/** The currency shown first: the one with the most spend (the server sends them in that order). */
export const pickCurrency = (days: AdsDaysDto, wanted: string | null) => days.currencies.find((c) => c.currency === wanted) ?? days.currencies[0] ?? null;

const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const shortDay = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

/**
 * The lines above the chart saying how far each connected platform has read (C3): one still in its first sync, one
 * reading its history (a backfill running) and one synced only to before the range's end. Nothing when every
 * platform covers the range.
 */
export function syncLines(synced: AdsDaysDto["synced"], range: DateRange, sources: DataSourceDto[]): string[] {
  return AD_BUDGET_PLATFORMS.flatMap((p) => {
    if (!(p in synced)) return [];
    const w = synced[p];
    const label = AD_PLATFORMS[p].label;
    if (!w) return [`${label}: reading the account's history. Its days show once the first sync is done.`];
    if (w.through >= range.to) return [];
    const backfilling = sources.some((s) => s.kind === AD_PLATFORMS[p].kind && s.sync?.backfill);
    return [backfilling ? `${label}: reading the account's history, through ${shortDay(w.through)} so far.` : `${label} synced through ${shortDay(w.through)}.`];
  });
}

/** True while some connected platform hasn't finished its first sync: the tab says so instead of "No ad spend". */
export const firstSyncRunning = (synced: AdsDaysDto["synced"]) => Object.values(synced).some((w) => w === null);

/** The page's URL without `?campaign=`: what has to be unchanged for Back to land on the same page. */
export function withoutCampaign(href: string): string {
  const url = new URL(href);
  url.searchParams.delete("campaign");
  return url.toString();
}

/**
 * How closing the campaign panel leaves the URL (review W1). "back" only when this page pushed the panel's entry and
 * nothing else in the URL has changed since (`pushedBase`: the URL without `campaign` at push time); a range picked
 * while the panel was open replaced that entry, so Back would bring the old range back: then the param is removed
 * in place.
 */
export function closeHow(pushedBase: string | null, href: string): "back" | "replace" {
  return pushedBase !== null && withoutCampaign(href) === pushedBase ? "back" : "replace";
}

/** A platform with no synced day in the range: its first sync runs, or its history ends before the range or starts after it. */
export function notSyncedFor(w: AdsDaysDto["synced"][AdBudgetPlatform], range: DateRange): boolean {
  return w === null || (w !== undefined && (w.through < range.from || range.to < w.from));
}

/**
 * The label beside the totals when the range starts before the platform's history (Search's words): the days they cover,
 * and whether older ones are still coming. Google Ads' older days aren't read, so nothing is promised there.
 * And the days in between that Meta never gave (`skipped`).
 */
export function coverNote(w: AdsDaysDto["synced"][AdBudgetPlatform], platform: AdBudgetPlatform, range: DateRange): string | null {
  if (!w || notSyncedFor(w, range)) return null;
  const to = w.through < range.to ? w.through : range.to;
  const gaps = (w.skipped ?? []).filter((s) => s.from <= to && s.to >= range.from).map((s) => rangeLabel({ from: s.from > range.from ? s.from : range.from, to: s.to < to ? s.to : to }));
  const gone = gaps.length ? `Meta didn't give its numbers for ${gaps.join(", ")}, so the totals leave them out. Reach, steps, placements, ages and countries are read live and may include them.` : null;
  if (w.from <= range.from) return gone;
  const older = platform !== "META" ? "" : w.historyRead ? " Meta has nothing older." : " Older data isn't here yet.";
  return `Totals cover ${rangeLabel({ from: w.from, to })} only.${older}${gone ? ` ${gone}` : ""}`;
}

/** No spend to show: the range was never read (still to come, or nothing there), was read in part (coverNote says which days), or had none. */
export function noSpendText(w: AdsDaysDto["synced"][AdBudgetPlatform], platform: AdBudgetPlatform, range: DateRange): string {
  if (coverNote(w, platform, range)) return "No ad spend in the days covered.";
  if (!notSyncedFor(w, range)) return "No ad spend in these dates.";
  if (w && range.to < w.from && (w.historyRead || platform === "GOOGLE")) {
    return `No numbers for these dates: ${platform === "GOOGLE" ? "Google Ads data starts on" : "Meta has nothing before"} ${rangeLabel({ from: w.from, to: w.from })}.`;
  }
  return "Not synced for these dates yet.";
}

/** The first day any connected platform's synced history holds (the chart's "Data from"); null when none has one. */
export function syncedFrom(synced: AdsDaysDto["synced"]): string | null {
  const froms = Object.values(synced).flatMap((w) => (w ? [w.from] : []));
  return froms.length ? froms.reduce((a, b) => (a < b ? a : b)) : null;
}

/** The table's rows: weeks when the chart draws weeks (owner), else days; newest first, only those with figures. */
export function tableRows(c: AdsDaysCurrency): (AdsGridDay & { days?: number })[] {
  return (c.weeks ?? c.days).filter((d) => d.figures).reverse();
}

/** The Days table's sort: by day, or by one figure (plan R1). */
export type DayFigureKey = "purchases" | "spend" | "impressions" | "purchaseValue" | "cpc" | "clicks" | "roas" | "ctr" | "cpm" | "costPerPurchase" | "addsToCart" | "paymentInfo";
export type DaySort = { key: "day" | DayFigureKey; dir: "asc" | "desc" };
/** Newest first, until a column is picked. */
export const DEFAULT_SORT: DaySort = { key: "day", dir: "desc" };

/**
 * The rows in the sort's order, as a new array. A figure a row doesn't have (no clicks, so no CPC) sorts last both
 * ways; ties keep the newest day first.
 */
export function sortRows<T extends Pick<AdsGridDay, "day" | "figures">>(rows: T[], sort: DaySort): T[] {
  const newest = (a: T, b: T) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0);
  if (sort.key === "day") return [...rows].sort((a, b) => (sort.dir === "desc" ? newest(a, b) : -newest(a, b)));
  const key = sort.key;
  const value = (r: T) => (r.figures?.[key] == null ? null : Number(r.figures[key]));
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? newest(a, b) : x === null ? 1 : -1;
    return x === y ? newest(a, b) : sort.dir === "desc" ? y - x : x - y;
  });
}

/**
 * The short partial tag text beside a row's day: "not all synced", "no euro rate" (R2), or for a cut week "3 days"
 * (together when several).
 */
export function partialShort(d: Pick<AdsGridDay, "state"> & { days?: number; missing?: AdBudgetPlatform[]; reason?: AdsGridDay["reason"] }): string | null {
  const unrated = d.state === "partial" && d.reason === "no_rate";
  const parts = [
    ...(d.days !== undefined && d.days < 7 ? [`${d.days} ${d.days === 1 ? "day" : "days"}`] : []),
    ...(d.state === "partial" && (!unrated || (d.missing?.length ?? 0) > 0) ? ["not all synced"] : []),
    ...(unrated ? ["no euro rate"] : []),
  ];
  return parts.length ? parts.join(", ") : null;
}

/** Purchases for a column: one decimal on every row when any row is fractional, so the points line up (S9). */
export function purchasesFormat(values: number[]): (n: number) => string {
  const fractional = values.some((n) => !Number.isInteger(purchasesShown(n)));
  return (n) => purchasesShown(n).toLocaleString(undefined, fractional ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 });
}

/** A count as people read it; a dash for none. */
export const whole = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString());
/** A ratio as a percent to two places (CTR); a dash for none. */
export const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
const purchases = (n: number) => purchasesShown(n).toLocaleString();

/** "1 campaign day", "3 campaign days": what the Meta funnel's `funnelMissing` counts. */
export const campaignDays = (n: number) => `${n.toLocaleString()} campaign ${n === 1 ? "day" : "days"}`;

/**
 * One currency's days (or weeks, when the server sends them) as the trend charts draw them: all ten figures, then the
 * Meta funnel (Add to carts, Payment info: null on a day with a campaign day not read yet, so it has no mark).
 */
export function adsTrend(c: AdsDaysCurrency): { days: TrendDay[]; figures: TrendFigure[]; weekly: boolean } {
  const list: (AdsDaysCurrency["days"][number] & { days?: number })[] = c.weeks ?? c.days;
  const cur = c.currency;
  const t = c.totals;
  const of = (v: (f: AdsFigures) => string | number | null) => list.map((d) => { const x = d.figures ? v(d.figures) : null; return x === null ? null : Number(x); });
  const funnelTotal = (v: number | null | undefined, missing = 0) => (v == null ? (missing ? `— (not available for ${campaignDays(missing)})` : "—") : `${whole(v)} in all`);
  const average = (v: string | null) => (v === null ? "—" : `${headlineMoney(v, cur)} on average`);
  return {
    weekly: !!c.weeks,
    days: list.map((d) => ({ day: d.day, days: d.days, partial: d.state === "partial" ? partialNote(d.missing, d.reason) : null, missing: d.figures ? "None" : "Not synced yet", read: !!d.figures })),
    figures: [
      { key: "spend", label: AD_WORDS.spend, values: of((f) => f.spend), total: `${headlineMoney(t.spend, cur)} in all`, ...moneyFormat(cur) },
      { key: "purchases", label: AD_WORDS.purchases, values: of((f) => f.purchases), total: `${purchases(t.purchases)} in all`, ...PURCHASES },
      { key: "purchaseValue", label: AD_WORDS.purchaseValue, values: of((f) => f.purchaseValue), total: `${headlineMoney(t.purchaseValue, cur)} in all`, ...moneyFormat(cur) },
      { key: "roas", label: AD_WORDS.roas, values: of((f) => f.roas), total: `${roas(t.roas)} overall`, ...TIMES },
      { key: "costPerPurchase", label: AD_WORDS.costPerPurchase, values: of((f) => f.costPerPurchase), total: average(t.costPerPurchase), ...averageMoney(cur) },
      { key: "impressions", label: AD_WORDS.impressions, values: of((f) => f.impressions), total: `${whole(t.impressions)} in all`, ...COUNT },
      { key: "clicks", label: AD_WORDS.clicks, values: of((f) => f.clicks), total: `${whole(t.clicks)} in all`, ...COUNT },
      { key: "ctr", label: AD_WORDS.ctr, values: of((f) => f.ctr), total: `${pct(t.ctr)} overall`, ...percentFormat(2) },
      { key: "cpc", label: AD_WORDS.cpc, values: of((f) => f.cpc), total: average(t.cpc), ...averageMoney(cur) },
      { key: "cpm", label: AD_WORDS.cpm, values: of((f) => f.cpm), total: average(t.cpm), ...averageMoney(cur) },
      { key: "addsToCart", label: AD_WORDS.addsToCart, values: of((f) => f.addsToCart ?? null), total: funnelTotal(t.addsToCart, t.funnelMissing), ...COUNT },
      { key: "paymentInfo", label: AD_WORDS.paymentInfo, values: of((f) => f.paymentInfo ?? null), total: funnelTotal(t.paymentInfo, t.funnelMissing), ...COUNT },
    ],
  };
}

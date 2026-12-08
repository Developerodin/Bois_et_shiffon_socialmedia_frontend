import { AD_BUDGET_PLATFORMS, AD_ID, AD_PLATFORMS, purchasesShown, type AdBudgetPlatform, type AdsDaysCurrency, type AdsDaysDto, type AdsGridDay, type DataSourceDto, type DateRange } from "@/shared";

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
export const campaignQuery = (c: CampaignRef) =>
  `platform=${c.platform}&accountId=${encodeURIComponent(c.accountId)}&campaignId=${encodeURIComponent(c.campaignId)}`;

/** "Partial: Google Ads not synced" for a day or week some platforms haven't read yet (owner N3). */
export const partialNote = (missing: AdBudgetPlatform[]) => `Partial: ${missing.map((p) => AD_PLATFORMS[p].label).join(" and ")} not synced`;

/** One bar and one ROAS point of the day pair: a day, or a Monday week (`days` of it inside the range). */
export type DayPoint = { day: string; days?: number; state: AdsGridDay["state"]; missing: AdBudgetPlatform[]; spend: number | null; roas: number | null };

/** The chart's points for one currency: its days, or its weeks when the range is long (B2). Unsynced: no value. */
export function chartPoints(c: AdsDaysCurrency): DayPoint[] {
  const list: (AdsGridDay & { days?: number })[] = c.weeks ?? c.days;
  return list.map((d) => ({ day: d.day, days: d.days, state: d.state, missing: d.missing, spend: d.figures ? Number(d.figures.spend) : null, roas: d.figures?.roas ?? null }));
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

/** A platform with nothing synced on or after `from` (its first sync, or a sync that stopped before the range). */
export function notSyncedFor(w: AdsDaysDto["synced"][AdBudgetPlatform], from: string): boolean {
  return w === null || (w !== undefined && w.through < from);
}

/** The first day any connected platform's synced history holds (the chart's "Synced from"); null when none has one. */
export function syncedFrom(synced: AdsDaysDto["synced"]): string | null {
  const froms = Object.values(synced).flatMap((w) => (w ? [w.from] : []));
  return froms.length ? froms.reduce((a, b) => (a < b ? a : b)) : null;
}

/**
 * The tab chart's title: per day or week; "Meta and Google added" when two platforms are synced in one currency; and,
 * while one platform still reads its history, whose figures these are (review S11).
 */
export function chartTitle(days: AdsDaysDto, weekly: boolean): string {
  const base = `Spend and ROAS per ${weekly ? "week" : "day"}`;
  const ready = AD_BUDGET_PLATFORMS.filter((p) => days.synced[p]);
  const reading = AD_BUDGET_PLATFORMS.filter((p) => p in days.synced && days.synced[p] === null);
  const names = (ps: AdBudgetPlatform[]) => ps.map((p) => AD_PLATFORMS[p].label).join(" and ");
  if (ready.length && reading.length) return `${base}, ${names(ready)} only while ${names(reading)} reads its history`;
  return `${base}${ready.length > 1 && days.currencies.length === 1 ? ", Meta and Google added" : ""}`;
}

/** The table's rows: weeks when the chart draws weeks (owner), else days; newest first, only those with figures. */
export function tableRows(c: AdsDaysCurrency): (AdsGridDay & { days?: number })[] {
  return (c.weeks ?? c.days).filter((d) => d.figures).reverse();
}

/** The short partial tag text beside a row's day: "No Google Ads", or for a cut week "3 days" (both when both). */
export function partialShort(d: Pick<AdsGridDay, "state" | "missing"> & { days?: number }): string | null {
  const parts = [
    ...(d.days !== undefined && d.days < 7 ? [`${d.days} ${d.days === 1 ? "day" : "days"}`] : []),
    ...(d.state === "partial" ? [`No ${d.missing.map((p) => AD_PLATFORMS[p].label).join(" or ")}`] : []),
  ];
  return parts.length ? parts.join(", ") : null;
}

/** Purchases for a column: one decimal on every row when any row is fractional, so the points line up (S9). */
export function purchasesFormat(values: number[]): (n: number) => string {
  const fractional = values.some((n) => !Number.isInteger(purchasesShown(n)));
  return (n) => purchasesShown(n).toLocaleString(undefined, fractional ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 });
}

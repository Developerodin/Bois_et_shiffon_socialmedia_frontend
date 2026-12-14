import { addDays, change, rangeDays } from "@/lib/data-api";
import type { AdBudgetPlatform, AdsDaysDto, AdsEuros, AdsSummaryDto, AdsTotals, DateRange } from "@/shared";

/** The figures a tile can show: the summary's five, and from the Days view clicks, impressions, CTR and average CPC. */
export type TileKey = "spend" | "purchases" | "purchaseValue" | "roas" | "costPerPurchase" | "clicks" | "impressions" | "ctr" | "cpc";
export type TileFigures = AdsTotals & { clicks: number | null; impressions: number | null; ctr: number | null; cpc: string | null };

/** The tiles in Looker's order per tab: Google leads with Cost, Meta with Orders (plan R1; R2 puts #Campaigns first on Meta). */
export const TILE_ORDER: Record<AdBudgetPlatform, TileKey[]> = {
  GOOGLE: ["spend", "purchases", "purchaseValue", "roas", "costPerPurchase", "clicks", "impressions", "ctr", "cpc"],
  META: ["purchases", "purchaseValue", "spend", "roas", "costPerPurchase", "clicks", "impressions", "ctr", "cpc"],
};

/** The same number of days right before `range` (the server's previousRange rule), asked for beside the range. */
export const previousRange = (r: DateRange): DateRange => ({ from: addDays(r.from, -rangeDays(r)), to: addDays(r.from, -1) });

/** One currency's tiles. `compare`: the platform's own history covers the previous period (else no "was"). */
export type TileSet = { currency: string; now: TileFigures; prev: TileFigures | null; compare: boolean; euros?: AdsEuros };

const withDays = (t: AdsTotals, days: AdsDaysDto | null): TileFigures => {
  const d = days?.currencies.find((c) => c.currency === t.currency)?.totals;
  return { ...t, clicks: d?.clicks ?? null, impressions: d?.impressions ?? null, ctr: d?.ctr ?? null, cpc: d?.cpc ?? null };
};

/**
 * The tiles per currency, in the summary's order (most spent first). The previous figures are matched by currency,
 * never by index (the order can swap between periods): the summary's previous totals, and clicks, impressions, CTR and
 * CPC from GET ads/days over previousRange. R2 replaces this with the summary's own report figures.
 */
export function tileSets(summary: AdsSummaryDto, days: AdsDaysDto, prevDays: AdsDaysDto | null, platform: AdBudgetPlatform): TileSet[] {
  const compare = summary.byPlatform.find((p) => p.platform === platform)?.previousCovered ?? false;
  return summary.totals.map((t) => {
    const before = summary.previous.find((p) => p.currency === t.currency);
    return {
      currency: t.currency,
      now: withDays(t, days),
      prev: before ? withDays(before, prevDays) : null,
      compare,
      euros: summary.euros?.find((e) => e.currency === t.currency),
    };
  });
}

const num = (v: string | number | null | undefined) => (v == null ? null : Number(v));
export const tileValue = (k: TileKey, f: TileFigures | null | undefined): number | null => (f ? num(f[k]) : null);

/**
 * How a tile moved, in neutral ink with ▲ ▼ (owner Q12): CTR in percentage points to two places, as the tile writes
 * CTR ("0.20 pts", C-L6; one place would say "0.0 pts" for a real move), every other figure a relative % (`change`).
 * Null when there is nothing to compare with.
 */
export function tileDelta(k: TileKey, now: TileFigures, prev: TileFigures | null): { dir: "up" | "down" | null; text: string } | null {
  const [a, b] = [tileValue(k, now), tileValue(k, prev)];
  if (k === "ctr") {
    if (a === null || b === null) return null;
    const pts = Math.round((a - b) * 10_000) / 100;
    return { dir: pts > 0 ? "up" : pts < 0 ? "down" : null, text: `${Math.abs(pts).toFixed(2)} pts` };
  }
  const c = change(a, b);
  if (c === null) return null;
  return { dir: c.startsWith("+") ? "up" : c.startsWith("−") ? "down" : null, text: c.replace(/^[+−]/, "") };
}

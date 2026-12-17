import { change } from "@/lib/data-api";
import { REPORT_CURRENCY, type AdBudgetPlatform, type AdsCounts, type AdsFigures, type AdsSummaryDto } from "@/shared";

/** The figures a tile can show: the report's figures, and the counts #Campaigns and #Active (R2). */
export type FigureKey = "spend" | "purchases" | "purchaseValue" | "roas" | "costPerPurchase" | "clicks" | "impressions" | "ctr" | "cpc" | "addsToCart";
export type TileKey = FigureKey | "campaigns" | "active";
/** One currency's figures, with the counts on the first (euro) set only. Figures are null where the server sent none. */
export type TileFigures = Omit<AdsFigures, "clicks" | "impressions"> & { clicks: number | null; impressions: number | null; campaigns?: number; active?: number | null };

/**
 * The tiles in Looker's order per tab: Meta leads with #Campaigns and #Active, then Orders (plan R2); Google keeps R1's
 * nine and adds the two counts after them (the plan names no Google place for them: see NOTES). R4 puts Add to carts
 * (the Meta funnel) after #Active and Cost per order last on Meta, as the plan's Meta tab; Google has no funnel (Q9).
 */
export const TILE_ORDER: Record<AdBudgetPlatform, TileKey[]> = {
  GOOGLE: ["spend", "purchases", "purchaseValue", "roas", "costPerPurchase", "clicks", "impressions", "ctr", "cpc", "campaigns", "active"],
  META: ["campaigns", "active", "addsToCart", "purchases", "purchaseValue", "spend", "roas", "clicks", "impressions", "ctr", "cpc", "costPerPurchase"],
};
/** Owner Q3: the true averages (total ÷ total), not Looker's sums of daily averages. */
export const ADS_AVERAGES_NOTE = "Averages are worked out from the totals, so they can differ from reports that add up daily averages.";
export const COUNT_WORDS = { campaigns: "#Campaigns", active: "#Active" } as const;

/**
 * One currency's tiles. `compare`: the platform's own history covers the previous period (else no "was").
 * `figureDeltas`: false when either period has days whose amounts stayed in their own currency for want of a rate,
 * so the euro figures don't compare like with like (the counts still do). `prevFigures`: false when the period before
 * has no figures in this currency because its amounts all lacked a rate: its figures read "was —" (never an invented
 * 0), the counts' "was" stays.
 */
export type TileSet = { currency: string; now: TileFigures; prev: TileFigures | null; compare: boolean; figureDeltas: boolean; prevFigures: boolean };

const withCounts = (f: AdsFigures, c: AdsCounts): TileFigures => ({ ...f, campaigns: c.campaigns, active: c.active });

/**
 * The tiles per currency from the summary's report (R2): EUR first, then each currency left in its own for want of a
 * rate (its own "In XYZ" section, no counts). Previous figures are matched by currency, never by index. A server
 * without the report (an older one) gives the totals alone.
 */
export function tileSets(summary: AdsSummaryDto, platform: AdBudgetPlatform): TileSet[] {
  const compare = summary.byPlatform.find((p) => p.platform === platform)?.previousCovered ?? false;
  const r = summary.report;
  if (!r) {
    return summary.totals.map((t) => {
      const before = summary.previous.find((p) => p.currency === t.currency);
      const bare = (x: typeof t): TileFigures => ({ ...x, clicks: null, impressions: null, ctr: null, cpc: null, cpm: null });
      return { currency: t.currency, now: bare(t), prev: before ? bare(before) : null, compare, figureDeltas: true, prevFigures: true };
    });
  }
  const unrated = r.noRate.now.length > 0 || r.noRate.previous.length > 0;
  const empty = (currency: string): AdsFigures => ({ currency, spend: "0.00", purchases: 0, purchaseValue: "0.00", roas: null, costPerPurchase: null, impressions: 0, clicks: 0, ctr: null, cpc: null, cpm: null });
  // The euro set always exists (the counts live on it), even when every amount stayed in its own currency.
  const now = r.now.some((f) => f.currency === REPORT_CURRENCY) ? r.now : [empty(REPORT_CURRENCY), ...r.now];
  return now.map((f, i) => {
    const found = r.previous.find((p) => p.currency === f.currency);
    const first = i === 0;
    // No euro entry before: a quiet period reads 0, but one whose amounts all lacked a rate has no euro figures.
    const before = found ?? (first ? empty(f.currency) : null);
    return {
      currency: f.currency,
      now: first ? withCounts(f, r.counts.now) : f,
      prev: before ? (first ? withCounts(before, r.counts.previous) : before) : null,
      compare,
      figureDeltas: !unrated,
      prevFigures: !!found || r.noRate.previous.length === 0,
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

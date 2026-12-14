/**
 * The ad figures' names on /ads (owner Q2): Cost, Orders, Order value, not Looker's "Net sales". One place, so the
 * tiles, the Days table, the charts' readouts, the campaign table and its panel say the same.
 * R2 (plan Task 3) moves this to shared/data-sources.ts, where the export headers need it too; R1 is web-only.
 */
export const AD_WORDS = {
  spend: "Cost",
  purchases: "Orders",
  purchaseValue: "Order value",
  roas: "ROAS",
  costPerPurchase: "Cost per order",
  clicks: "Clicks",
  impressions: "Impressions",
  ctr: "CTR",
  cpc: "Average CPC",
  cpm: "CPM",
} as const;
export type AdWord = keyof typeof AD_WORDS;

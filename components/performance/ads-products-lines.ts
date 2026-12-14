import { money } from "@/components/data/shared";
import type { AdsCampaignProduct, AdsCampaignProductsDto } from "@/shared";

/** The Products section's window: the last 30 days (the server's order) or the last 7. */
export type ProductWindow = "30" | "7";
export type ProductsView = Omit<AdsCampaignProductsDto, "reason"> & { reason?: AdsCampaignProductsDto["reason"] | "not_read" };

const totalsOf = (p: AdsCampaignProduct, w: ProductWindow) => (w === "30" ? p.last30 : p.last7);
/** Has the product any figures in the window (a product Google listed for 30 days may have none in the last 7)? */
export const hasWindow = (p: AdsCampaignProduct, w: ProductWindow) => {
  const t = totalsOf(p, w);
  return Number(t.cost) !== 0 || t.clicks !== 0 || Number(t.conversions) !== 0;
};

/** The list for a window: 30 days as the server sent it (by 30-day cost); 7 days by 7-day cost, products without 7-day figures last. */
export function sortedFor(list: AdsCampaignProduct[], w: ProductWindow): AdsCampaignProduct[] {
  if (w === "30") return list;
  return list
    .map((p, i) => ({ p, i, has: hasWindow(p, "7") }))
    .sort((a, b) => Number(b.has) - Number(a.has) || Number(b.p.last7.cost) - Number(a.p.last7.cost) || a.i - b.i)
    .map((x) => x.p);
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** A row's figures for a window, in the account currency (the campaign table's formatter); "—" with nothing else when the window has none. */
export function productFigures(p: AdsCampaignProduct, w: ProductWindow, currency: string): { cost: string; clicks: string | null; conversions: string | null } {
  if (!hasWindow(p, w)) return { cost: "—", clicks: null, conversions: null };
  const t = totalsOf(p, w);
  const conv = Number(t.conversions);
  return { cost: money(t.cost, currency), clicks: plural(t.clicks, "click", "clicks"), conversions: `${conv.toLocaleString()} ${conv === 1 ? "conversion" : "conversions"}` };
}

/** The footer: where the list comes from, when it was read (local time, the account's zone named), stock and unmatched notes when they apply. */
export function footerLines(p: NonNullable<ProductsView["products"]>): string[] {
  const at = new Date(p.readAt);
  const time = at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const day = at.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const zone = p.timeZone ? ` (${p.timeZone})` : "";
  const lines = [
    p.source === "SHOPPING" ? "From Google's Shopping data" : "From the product pages the ads link to",
    `Read from Google at ${time} on ${day} (your time). Figures are Google's, up to the end of the day before the read, in the ad account's time zone${zone}. Conversions as Google counts them.`,
  ];
  if (p.list.some((x) => x.stock === "out")) lines.push("Stock is the shop's today; figures are for past days.");
  if (p.unmatched) lines.push(`${p.unmatched.toLocaleString()} not in your catalogue`);
  return lines;
}

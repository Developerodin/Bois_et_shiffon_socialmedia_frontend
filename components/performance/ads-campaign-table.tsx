"use client";

import { money } from "@/components/data/shared";
import { pct, purchasesFormat, whole } from "@/components/performance/ads-days";
import { PageSection } from "@/components/ui/page-section";
import { ScrollTable } from "@/components/ui/scroll-table";
import { roas } from "@/lib/performance-summary";
import { cn } from "@/lib/utils";
import { AD_WORDS, adAccountShown, type AdBudgetPlatform, type AdCampaignFilter, type AdCampaignState, type AdsCampaignDto, type GoogleDeliveryStatus } from "@/shared";

/** A campaign's state from its last campaign read; a dash before one (owner, 2026-12-08). */
const STATE_LABEL: Record<AdCampaignState, string> = { ACTIVE: "Active", PAUSED: "Paused", ENDED: "Ended", REMOVED: "Removed" };
export const stateLabel = (s: AdCampaignState | null) => (s ? STATE_LABEL[s] : "—");
const DELIVERY_LABEL: Record<GoogleDeliveryStatus, string> = {
  ELIGIBLE: "Eligible", LIMITED: "Limited", LEARNING: "Learning", PENDING: "Pending", NOT_ELIGIBLE: "Not eligible", MISCONFIGURED: "Misconfigured",
  PAUSED: "Paused", ENDED: "Ended", REMOVED: "Removed", UNKNOWN: "Unknown",
};
/** Google's own delivery status, on every Google campaign that was read, "Eligible" included (owner, 2026-12-09); empty for Meta. No reasons. */
export const deliveryLabel = (c: Pick<AdsCampaignDto, "deliveryStatus">) => (c.deliveryStatus ? `Delivery: ${DELIVERY_LABEL[c.deliveryStatus]}` : "");
/**
 * "€25.00 / day" or "€1,000.00 lifetime", in the budget's own currency (the ad account's, not the row's euros);
 * empty when the budget sits on the ad sets (Meta). Google's shared ones say so.
 */
export const budgetLabel = (c: AdsCampaignDto) =>
  c.budget ? `${money(c.budget.amount, c.budget.currency)}${c.budget.period === "DAILY" ? " / day" : " lifetime"}${c.budget.shared ? " (shared)" : ""}` : "";
/**
 * A campaign's budget cell: on the report a budget converted to euros carries the ad account's own amount on hover and
 * for screen readers (owner 2026-12-14).
 */
export function BudgetCell({ c }: { c: AdsCampaignDto }) {
  const o = c.budget?.original;
  if (!o) return <>{budgetLabel(c)}</>;
  const own = `${budgetLabel({ ...c, budget: { ...c.budget!, amount: o.amount, currency: o.currency } })} in the ad account’s currency`;
  return (
    <span title={own}>
      {budgetLabel(c)}
      <span className="sr-only"> ({own})</span>
    </span>
  );
}
const FILTERS: { value: AdCampaignFilter; label: string }[] = [{ value: "active", label: "Ongoing" }, { value: "all", label: "All" }];

/**
 * The Ads tab's campaign table (one row per campaign and currency, highest spend first, as loaded) with its Ongoing /
 * All switch. A name opens the campaign's days in the side panel (`?campaign=`).
 */
export function AdsCampaignTable({ campaigns, filter, onFilter, onOpenCampaign }: {
  campaigns: AdsCampaignDto[];
  filter: AdCampaignFilter; onFilter: (f: AdCampaignFilter) => void;
  onOpenCampaign: (c: { platform: AdBudgetPlatform; accountId: string; campaignId: string }) => void;
}) {
  const campaignPurchases = purchasesFormat(campaigns.map((c) => c.purchases));
  return (
    <PageSection
      id="ads-campaigns"
      title="Campaigns"
      className="pt-2"
      actions={
        <div role="group" aria-label="Which campaigns" className="inline-flex rounded-md border border-border p-0.5 text-xs">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => onFilter(f.value)}
              className={cn(
                "rounded-sm px-2.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filter === f.value ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      }
    >
      {campaigns.length ? (
      <div className="-mx-5">
      <ScrollTable label="Campaigns table, scrolls">
        {(scrolled) => {
        // The name column stays in view while the figures scroll under it (owner, 2026-12-09), as the Days
        // table pins its day: the card's own surface, and an edge only once something is under it. The edge is
        // a line drawn inside the cell: a box-shadow on a cell of a collapsed-border table isn't painted.
        const pin = `sticky left-0 z-10 bg-card ${scrolled ? "after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border" : ""}`;
        return (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr className="[&>th]:whitespace-nowrap">
              <th scope="col" className={`${pin} px-5 py-2.5 font-medium max-sm:pr-3`}>Campaign</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Budget</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">{AD_WORDS.spend}</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">{AD_WORDS.purchases}</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">{AD_WORDS.purchaseValue}</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">ROAS</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">{AD_WORDS.costPerPurchase}</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Clicks</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">CTR</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">{AD_WORDS.cpc}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {campaigns.map((c) => (
              <tr key={`${c.platform}:${c.accountId}:${c.campaignId}:${c.currency}`}>
                {/* On a phone the pinned name takes at most about half the width; the panel it opens names it whole. */}
                <td className={`${pin} max-w-72 px-5 py-2.5 font-medium max-sm:max-w-44 max-sm:pr-3`}>
                  {/* Opens the campaign's days in the side panel (`?campaign=`). */}
                  <button
                    type="button"
                    onClick={() => onOpenCampaign({ platform: c.platform, accountId: c.accountId, campaignId: c.campaignId })}
                    title={`${c.campaignName} (${adAccountShown(c.platform, c.accountId)}): open its days`}
                    className="block max-w-full truncate rounded-sm text-left underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {c.campaignName}
                  </button>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                  {stateLabel(c.status)}
                  {c.deliveryStatus ? <span className="block text-xs">{deliveryLabel(c)}</span> : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums"><BudgetCell c={c} /></td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(c.spend, c.currency)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{campaignPurchases(c.purchases)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(c.purchaseValue, c.currency)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{roas(c.roas)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(c.costPerPurchase, c.currency)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{whole(c.clicks)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{pct(c.ctr)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(c.cpc, c.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        );
        }}
      </ScrollTable>
      </div>
      ) : (
        <p className="text-sm text-muted-foreground">{filter === "active" ? "No campaigns running now." : "No campaigns in these dates."}</p>
      )}
    </PageSection>
  );
}

"use client";

import { Fragment, useCallback, useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { money } from "@/components/data/shared";
import { pct, purchasesFormat, whole } from "@/components/performance/ads-days";
import { DAY_YEAR } from "@/components/data/day-axis";
import { ApiError, request } from "@/components/settings/api";
import { useLoad } from "@/components/settings/shared";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { useIndicator } from "@/components/ui/use-indicator";
import { PageSection } from "@/components/ui/page-section";
import { ScrollTable } from "@/components/ui/scroll-table";
import { rangeQuery, type DateRange } from "@/lib/data-api";
import { knownProblem, liveCause } from "@/lib/known-problem";
import { roas } from "@/lib/performance-summary";
import { cn } from "@/lib/utils";
import {
  AD_PLATFORMS, AD_WORDS, REPORT_CURRENCY, adAccountShown, problemText, type AccountProblemId, type AdBudgetPlatform, type AdCampaignFilter, type AdCampaignState, type AdsCampaignDto, type AdsReach, type AdsReachDto,
  type GoogleDeliveryStatus,
} from "@/shared";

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

/** The reach columns' one line when Meta's read failed: fixed words, never the server's. */
export const REACH_ERROR = "Reach and frequency couldn't be read from Meta just now, so they show —.";
/** The same when Meta's login has to be connected again (a 409 from ads/reach): a retry won't help. */
export const REACH_RECONNECT = "Reach and frequency need Meta Ads to be reconnected, so they show —. Reconnect it in Connections.";

/** What a 409 says: to reconnect, or why when the cause has no use for that (an unpaid account, a fault of ours). */
const reconnectLine = (cause: AccountProblemId | undefined) =>
  cause && !knownProblem(cause)!.buttons.some((b) => b === "reconnect" || b === "connections") ? `Reach and frequency couldn't be read, so they show —. ${problemText(cause, "Meta")}` : REACH_RECONNECT;

/** The figures a row of the table shows, campaign, ad set or Grand total alike. */
type RowFigures = Pick<AdsCampaignDto, "currency" | "spend" | "purchases" | "purchaseValue" | "roas" | "costPerPurchase" | "impressions" | "clicks" | "ctr" | "cpc">;

const cents = (v: string) => Math.round(Number(v) * 100);
/**
 * The Grand total of the shown campaign rows (C-L3), one per currency (amounts are never added across currencies),
 * REPORT_CURRENCY's first (the row that carries the whole account's reach), then the rows' order of first appearance: cost, orders, order value, clicks and impressions summed (money in whole cents),
 * the ratios worked out from those sums, never averaged. Ad set rows are parts of their campaign, so they aren't added
 * again. Reach is never summed (unique people can't be): the total row shows the whole account's.
 */
export function shownTotals(rows: AdsCampaignDto[]): RowFigures[] {
  const by = new Map<string, { spend: number; value: number; purchases: number; impressions: number; clicks: number }>();
  for (const r of rows) {
    const t = by.get(r.currency) ?? { spend: 0, value: 0, purchases: 0, impressions: 0, clicks: 0 };
    by.set(r.currency, { spend: t.spend + cents(r.spend), value: t.value + cents(r.purchaseValue), purchases: t.purchases + r.purchases, impressions: t.impressions + r.impressions, clicks: t.clicks + r.clicks });
  }
  return [...by].sort(([a], [b]) => Number(b === REPORT_CURRENCY) - Number(a === REPORT_CURRENCY)).map(([currency, t]) => {
    const purchases = Math.round(t.purchases * 100) / 100;
    return {
      currency, spend: (t.spend / 100).toFixed(2), purchases, purchaseValue: (t.value / 100).toFixed(2),
      roas: t.spend ? Math.round((t.value / t.spend) * 100) / 100 : null,
      costPerPurchase: purchases ? (t.spend / 100 / purchases).toFixed(2) : null,
      impressions: t.impressions, clicks: t.clicks,
      ctr: t.impressions ? Math.round((t.clicks / t.impressions) * 10_000) / 10_000 : null,
      cpc: t.clicks ? (t.spend / 100 / t.clicks).toFixed(2) : null,
    };
  });
}

/**
 * Reach and frequency for the range (GET ads/reach, a live Meta read kept 15 minutes on the server): their own load,
 * keyed on the range only, so the Ongoing/All switch never asks again (P-F6), and started beside the figures (`read`),
 * never inside the tab's own requests; asked again when the Meta account's synced day moves (the held days may have
 * grown). `show` false: Google, or no permission (403 hides the columns). `cells` gives "…" while loading (or while
 * the answer is for another range), "—" on an error or where Meta sent no number. `problem`: the fixed line to show
 * (409 asks to reconnect, or says the cause when reconnecting wouldn't help). `held`: the days the numbers cover when they stop before the range asked, else null.
 */
function useReach(base: string, platform: AdBudgetPlatform, range: DateRange, syncedThrough: string | null, read: <T>(url: string) => Promise<T>) {
  const { from, to } = range;
  const fetcher = useCallback(
    () => read<AdsReachDto>(`${base}/ads/reach?${rangeQuery(from, to)}`).then(
      (dto) => ({ from, to, dto, reconnect: null }),
      // A login to reconnect is its own answer, with its own words: trying again won't help.
      (e: unknown) => { if (e instanceof ApiError && e.status === 409) return { from, to, dto: { reach: null } as AdsReachDto, reconnect: reconnectLine(liveCause(e.data)) }; throw e; },
    ),
    // syncedThrough: not in the URL, but a newer synced day can widen the held days.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, from, to, syncedThrough, read],
  );
  const { state } = useLoad(platform === "META" ? fetcher : null);
  const show = platform === "META" && state.kind !== "forbidden";
  const current = state.kind === "ready" && state.data.from === from && state.data.to === to ? state.data : null;
  const reconnect = current?.reconnect;
  const ready = current && !reconnect ? current.dto.reach : undefined;
  const failed = state.kind === "error" || reconnect;
  const r = ready?.range;
  const held = r && r.to < to ? r : null;
  const cells = (r: AdsReach | null | undefined): [string, string] =>
    failed ? ["—", "—"]
    : ready === undefined ? ["…", "…"]
    : [r?.reach == null ? "—" : r.reach.toLocaleString(), r?.frequency == null ? "—" : r.frequency.toFixed(1)];
  return {
    show, failed, cells, held,
    problem: reconnect ? reconnect : failed ? REACH_ERROR : null,
    campaign: (id: string) => cells(ready?.campaigns[id]),
    adSet: (id: string) => cells(ready?.adSets[id]),
    account: () => cells(ready?.account),
  };
}

const NUM = "px-3 py-2.5 text-right tabular-nums";

/** Cost through Average CPC for one row: the same cells for a campaign, an ad set and a Grand total. */
function FigureCells({ f, purchases }: { f: RowFigures; purchases: (n: number) => string }) {
  return (
    <>
      <td className={NUM}>{money(f.spend, f.currency)}</td>
      <td className={NUM}>{purchases(f.purchases)}</td>
      <td className={NUM}>{money(f.purchaseValue, f.currency)}</td>
      <td className={NUM}>{roas(f.roas)}</td>
      <td className={NUM}>{money(f.costPerPurchase, f.currency)}</td>
      <td className={NUM}>{whole(f.clicks)}</td>
      <td className={NUM}>{pct(f.ctr)}</td>
      <td className={NUM}>{money(f.cpc, f.currency)}</td>
    </>
  );
}

/**
 * The Ads tab's campaign table (one row per campaign and currency, highest spend first, as loaded) with its Ongoing /
 * All switch. A name opens the campaign's days in the side panel (`?campaign=`). On Meta (R4): each campaign with ad
 * sets (`?adsets=1`) has a disclosure button showing them as indented rows under it, "Expand all" opens every one, and
 * "Export ad sets" writes them to Excel (totals and per day); Reach and Frequency come from useReach, merged by id. The
 * Grand total sums the shown campaign rows (shownTotals); its reach and frequency are the whole account's.
 * Ceiling: every ad set row is rendered (hidden until opened), a few hundred per account; past that, render on open.
 */
export function AdsCampaignTable({ base, platform, range, syncedThrough = null, read = request, campaigns, filter, onFilter, onOpenCampaign }: {
  base: string; platform: AdBudgetPlatform; range: DateRange;
  /** The Meta account's last synced day: a newer one asks for reach again. */ syncedThrough?: string | null;
  /** Asks for reach: the Ads tab's hands over the answer it started with the figures. */ read?: <T>(url: string) => Promise<T>;
  campaigns: AdsCampaignDto[];
  filter: AdCampaignFilter; onFilter: (f: AdCampaignFilter) => void;
  onOpenCampaign: (c: { platform: AdBudgetPlatform; accountId: string; campaignId: string }) => void;
}) {
  const campaignPurchases = purchasesFormat(campaigns.map((c) => c.purchases));
  const reach = useReach(base, platform, range, syncedThrough, read);
  const uid = useId();
  const { ref: filterRef, style: pill } = useIndicator<HTMLDivElement>(filter, "box");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const keyOf = (c: AdsCampaignDto) => `${c.platform}:${c.accountId}:${c.campaignId}:${c.currency}`;
  const setsOf = (c: AdsCampaignDto) => (platform === "META" ? c.adSets ?? [] : []);
  const withSets = campaigns.filter((c) => setsOf(c).length).map(keyOf);
  const allOpen = withSets.length > 0 && withSets.every((k) => open.has(k));
  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const totals = shownTotals(campaigns);
  const touch = "size-6 pointer-coarse:size-11";
  const reachCells = (v: [string, string], note?: ReactNode) => (reach.show ? v.map((x, i) => <td key={i} className={cn(NUM, "whitespace-nowrap")}>{x}{note}</td>) : null);
  return (
    <PageSection
      id="ads-campaigns"
      title="Campaigns"
      className="pt-2"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div ref={filterRef} role="group" aria-label="Which campaigns" className="relative inline-flex rounded-md border border-border p-0.5 text-xs">
            <span aria-hidden="true" className="slide-indicator pointer-events-none absolute left-0 top-0 rounded-sm bg-muted [--slide-width:250ms]" style={pill} />
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => onFilter(f.value)}
                className={cn(
                  "relative rounded-sm px-2.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  filter === f.value ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                  filter === f.value && pill.opacity !== 1 && "bg-muted",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          {withSets.length ? (
            <button
              type="button"
              onClick={() => setOpen(allOpen ? new Set() : new Set(withSets))}
              className="rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
          ) : null}
          {platform === "META" && campaigns.length ? (
            <ExportCsvButton url={`${base}/ads/export?format=xlsx&view=adsets&${rangeQuery(range.from, range.to)}&platform=META`} label="Export ad sets to Excel" filename={`${AD_PLATFORMS.META.slug}-adsets-${range.from}-${range.to}.xlsx`} />
          ) : null}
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
              {reach.show ? (
                <>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Reach</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Frequency</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {campaigns.map((c, ci) => {
              const k = keyOf(c);
              const sets = setsOf(c);
              const ids = sets.map((_, i) => `${uid}-${ci}-${i}`);
              const isOpen = open.has(k);
              const name = (
                // Opens the campaign's days in the side panel (`?campaign=`).
                <button
                  type="button"
                  onClick={() => onOpenCampaign({ platform: c.platform, accountId: c.accountId, campaignId: c.campaignId })}
                  title={`${c.campaignName} (${adAccountShown(c.platform, c.accountId)}): open its days`}
                  className={cn("max-w-full truncate rounded-sm text-left underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", withSets.length ? "min-w-0" : "block")}
                >
                  {c.campaignName}
                </button>
              );
              return (
                <Fragment key={k}>
                  <tr>
                    {/* On a phone the pinned name takes at most about half the width; the panel it opens names it whole. */}
                    <td className={`${pin} max-w-72 px-5 py-2.5 font-medium max-sm:max-w-44 max-sm:pr-3`}>
                      {withSets.length ? (
                        <span className="flex items-center gap-1">
                          {sets.length ? (
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              aria-controls={ids.join(" ")}
                              aria-label={`Ad sets of ${c.campaignName}`}
                              onClick={() => toggle(k)}
                              className={cn("-ml-1 inline-flex shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", touch)}
                            >
                              <ChevronRight className={cn("size-4 transition-transform motion-reduce:transition-none", isOpen && "rotate-90")} aria-hidden="true" />
                            </button>
                          ) : (
                            <span aria-hidden="true" className={cn("-ml-1 shrink-0", touch)} />
                          )}
                          {name}
                        </span>
                      ) : name}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                      {stateLabel(c.status)}
                      {c.deliveryStatus ? <span className="block text-xs">{deliveryLabel(c)}</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums"><BudgetCell c={c} /></td>
                    <FigureCells f={c} purchases={campaignPurchases} />
                    {reachCells(reach.campaign(c.campaignId))}
                  </tr>
                  {sets.map((s, i) => (
                    <tr key={s.adSetId} id={ids[i]} hidden={!isOpen}>
                      {/* Indented under its campaign; the hidden prefix says what the row is to a screen reader. */}
                      <td className={`${pin} max-w-72 py-2.5 pl-12 pr-5 text-muted-foreground max-sm:max-w-44 max-sm:pl-8 max-sm:pr-3`}>
                        <span className="block truncate" title={s.adSetName}><span className="sr-only">Ad set: </span>{s.adSetName}</span>
                      </td>
                      <td className="px-3 py-2.5" />
                      <td className="px-3 py-2.5" />
                      <FigureCells f={s} purchases={campaignPurchases} />
                      {reachCells(reach.adSet(s.adSetId))}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot className="border-t border-border font-medium">
            {totals.map((t, i) => (
              <tr key={t.currency}>
                <th scope="row" className={`${pin} whitespace-nowrap px-5 py-2.5 text-left max-sm:pr-3`}>{totals.length > 1 ? `Grand total in ${t.currency} (shown rows)` : "Grand total (shown rows)"}</th>
                <td className="px-3 py-2.5" />
                <td className="px-3 py-2.5" />
                <FigureCells f={t} purchases={campaignPurchases} />
                {/* Never a sum of the rows' reach: the whole account's, said so. */}
                {i === 0 ? reachCells(reach.account(), <span className="block text-xs font-normal text-muted-foreground">whole account</span>) : reachCells(["", ""])}
              </tr>
            ))}
          </tfoot>
        </table>
        );
        }}
      </ScrollTable>
      {reach.show && reach.problem ? <p className="px-5 pt-2 text-xs text-muted-foreground">{reach.problem}</p> : null}
      {reach.show && reach.held ? (
        <p className="px-5 pt-2 text-xs text-muted-foreground">
          Reach and frequency for {DAY_YEAR.formatRange(new Date(`${reach.held.from}T00:00:00Z`), new Date(`${reach.held.to}T00:00:00Z`))}, the days synced so far.
        </p>
      ) : null}
      </div>
      ) : (
        <p className="text-sm text-muted-foreground">{filter === "active" ? "No campaigns running now." : "No campaigns in these dates."}</p>
      )}
    </PageSection>
  );
}

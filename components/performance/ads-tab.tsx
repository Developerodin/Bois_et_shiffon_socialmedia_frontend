"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Megaphone } from "lucide-react";
import { request, settingsApi } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { PageSection } from "@/components/ui/page-section";
import { cn } from "@/lib/utils";
import { headlineMoney, money } from "@/components/data/shared";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { MetaAccessFix } from "@/components/performance/meta-access-fix";
import { SyncedAt, useReloadWhenSynced } from "@/components/data/synced-at";
import { AdBudgets } from "@/components/performance/ad-budgets";
import { campaignDays, firstSyncRunning, notSyncedFor, purchasesFormat, syncLines } from "@/components/performance/ads-days";
import { ScrollTable } from "@/components/ui/scroll-table";
import { AdsBreakdownSections } from "@/components/performance/ads-breakdown";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { PanelSkeleton } from "@/components/social/analytics/analytics-view";
import { AdsDaysSection, CampaignPeek, useCampaignParam } from "@/components/performance/ads-days-view";
import { AD_WORDS } from "@/shared";
import { COUNT_WORDS, TILE_ORDER, tileDelta, tileSets, tileValue, type TileKey, type TileSet } from "@/components/performance/ads-tiles";
import { brandApi, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { ADS_CURRENCY_NOTE, roas } from "@/lib/performance-summary";
import {
  AD_PLATFORMS, REPORT_CURRENCY, adAccountShown, purchasesShown, type AdBudgetPlatform, type AdCampaignFilter, type AdCampaignState, type AdsCampaignDto, type AdsCampaignsDto, type AdsDaysDto, type AdsSummaryDto,
  type DataSourceDto, type GoogleDeliveryStatus, type ShopRevenueOverSpend,
} from "@/shared";

// ---- formatting ---------------------------------------------------------------------------------------------------

const whole = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString());

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
/** Purchases as people read them: whole when whole, else 1 decimal (Google's conversions are fractional). */
const purchases = (n: number | null | undefined) => (n == null ? "—" : purchasesShown(n).toLocaleString());

const PLATFORM_LIST = Object.keys(AD_PLATFORMS) as AdBudgetPlatform[];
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
const platformOf = (kind: string) => PLATFORM_LIST.find((p) => AD_PLATFORMS[p].kind === kind);
/** The footnote line for each connected platform: how its purchases are counted. */
export const PLATFORM_NOTE: Record<AdBudgetPlatform, string> = {
  META: "Meta Ads: orders, order value and ROAS are as Meta reports them, with Ads Manager’s default attribution.",
  GOOGLE: "Google Ads: orders are conversions in the Purchase category only, as Google attributes them, so they can be fractional and keep growing for up to 30 days.",
};
/**
 * The line above the totals, in Search's words (review S10): "Compared with …" when they are compared; else why not
 * (owner: no comparison against days before an account's synced history), from the day the history starts.
 */
export function beforeNote(summary: AdsSummaryDto, synced: AdsDaysDto["synced"]): string {
  const span = DAY.formatRange(new Date(`${summary.previousRange.from}T00:00:00Z`), new Date(`${summary.previousRange.to}T00:00:00Z`));
  if (!summary.previousCovered) {
    const froms = Object.values(synced).flatMap((w) => (w ? [w.from] : []));
    const from = froms.length ? froms.reduce((a, b) => (a > b ? a : b)) : null;
    return from ? `Ad data from ${dayLabel(from)}, so there's no comparison with ${span}.` : `No comparison: ${span} is before the synced ad history.`;
  }
  return `Compared with ${span}.`;
}
/**
 * How the amounts were made (R2, with the owner's admin-set rates): in euros, each day at the rate set for that day;
 * the days some amounts stayed in their own currency for want of a rate, by name (a few, then a count); and, whenever
 * either period has such days (the figures' deltas hide then), that the changes are hidden. Null for an older server.
 */
export function reportNote(summary: AdsSummaryDto): string | null {
  const r = summary.report;
  if (!r) return null;
  const parts = ["In euros, each day at the rate set for that day."];
  const n = r.noRate.now;
  if (n.length) {
    const named = n.slice(0, 5).map(dayLabel).join(", ");
    parts.push(`No euro rate is set for ${n.length === 1 ? "1 day" : `${n.length} days`} (${named}${n.length > 5 ? `, and ${n.length - 5} more` : ""}): those amounts are shown in their own currency, and the changes are hidden.`);
  } else if (r.noRate.previous.length) parts.push("Some days of the period before have no euro rate, so the changes are hidden.");
  return parts.join(" ");
}

/** Owner Q3: the true averages (total ÷ total), not Looker's sums of daily averages. */
export const ADS_AVERAGES_NOTE = "Averages are worked out from the totals, so they can differ from reports that add up daily averages.";

/** How each tile writes its figure, and why it may have none. */
const TILE: Record<TileKey, { format: (v: number, currency: string) => string; missing?: string }> = {
  campaigns: { format: (v) => whole(v) },
  active: { format: (v) => whole(v), missing: "No day held in these dates" },
  spend: { format: (v, c) => headlineMoney(v, c) },
  purchases: { format: (v) => purchases(v) },
  purchaseValue: { format: (v, c) => headlineMoney(v, c) },
  roas: { format: (v) => roas(v), missing: "Nothing spent" },
  costPerPurchase: { format: (v, c) => headlineMoney(v, c), missing: "No orders" },
  clicks: { format: (v) => whole(v) },
  impressions: { format: (v) => whole(v) },
  ctr: { format: (v) => pct(v), missing: "No impressions" },
  cpc: { format: (v, c) => headlineMoney(v, c), missing: "No clicks" },
  addsToCart: { format: (v) => whole(v) },
};
/** Why a tile has no figure: Add to carts says how many campaign days Meta's funnel hasn't been read for (R4). */
const missingWhy = (k: TileKey, f: TileSet["now"]) => (k === "addsToCart" && f.funnelMissing ? `Not available for ${campaignDays(f.funnelMissing)}` : TILE[k].missing);

/**
 * The tiles of each currency in the tab's order (TILE_ORDER), with "▲ 12% · was …" in neutral ink when the platform's
 * history covers the previous period (owner Q12; CTR in points), then the Q3 line once under them all. The counts sit
 * in the first (euro) set only; a currency left in its own for want of a rate gets its own section saying why. A
 * figure's delta is hidden when either period has such days (the counts' stays).
 */
export function AdsTiles({ sets, platform }: { sets: TileSet[]; platform: AdBudgetPlatform }) {
  return (
    <>
      {sets.map((s) => {
        const order = TILE_ORDER[platform].filter((k) => (k !== "campaigns" && k !== "active") || s.now.campaigns !== undefined);
        return (
        <section key={s.currency} aria-label={`Ad figures in ${s.currency}`} className="flex flex-col gap-3">
          {sets.length > 1 ? <h2 className="px-1 font-display text-lg font-medium">In {s.currency}</h2> : null}
          {sets.length > 1 && s.currency !== REPORT_CURRENCY ? (
            <p className="-mt-2 px-1 text-sm text-muted-foreground">No euro rate is set for {s.currency} on these days, so these amounts stay in {s.currency}. A platform admin sets rates in Admin → Currency rates.</p>
          ) : null}
          <AnalyticsMetricGrid count={order.length}>
            {order.map((k) => {
              const t = TILE[k];
              const counted = k === "campaigns" || k === "active";
              const d = s.compare && (counted || s.figureDeltas) ? tileDelta(k, s.now, s.prev) : null;
              const before = counted || s.prevFigures ? tileValue(k, s.prev) : null;
              return (
                <AnalyticsMetricCard
                  key={k}
                  fit
                  label={counted ? COUNT_WORDS[k] : AD_WORDS[k]}
                  value={tileValue(k, s.now)}
                  format={(v) => t.format(v, s.currency)}
                  missing={missingWhy(k, s.now)}
                  before={s.compare ? (before === null ? "—" : t.format(before, s.currency)) : undefined}
                  delta={d ? <>{d.dir ? <><span aria-hidden="true">{d.dir === "up" ? "▲" : "▼"}</span><span className="sr-only">{d.dir}</span> </> : null}{d.text}</> : null}
                />
              );
            })}
          </AnalyticsMetricGrid>
        </section>
        );
      })}
      {sets.length ? <p className="-mt-1 px-1 text-xs text-muted-foreground">{ADS_AVERAGES_NOTE}</p> : null}
    </>
  );
}

/** Shop revenue ÷ ad spend, only sent to people who may see sales; says why there is no figure, and an old rate. */
export function ratioLine(r: ShopRevenueOverSpend): string {
  if (r.ratio === null) {
    const why = r.why === "no_spend" ? "no ad spend in these dates"
      : r.why === "currencies" ? "the shop sells in several currencies"
      : r.why === "no_rate" ? "no exchange rate yet"
      : r.why === "vat_missing" ? "some orders' VAT couldn't be read"
      : "net sales without VAT don't cover these dates yet";
    return `Shop revenue ÷ ad spend: — (${why}).`;
  }
  const stale = r.staleRateFrom ? ` Uses an exchange rate from ${dayLabel(r.staleRateFrom)}.` : "";
  return `Shop revenue ÷ ad spend: ${r.ratio.toFixed(2)}× (net sales without VAT ÷ all ad spend, Meta and Google together, in ${r.currency}; Shopify days and ad account days may differ by a few hours).${stale}`;
}

// ---- the tab ------------------------------------------------------------------------------------------------------

/**
 * One platform's ad spend and results (Meta Ads or Google Ads, each its own tab) for the range ("YYYY-MM-DD"), per currency,
 * per day (the trend charts and the Days table) and per campaign; a campaign opens its days in a side panel
 * (`?campaign=`). Connected ad accounts only, each platform up to its own synced day. ads.read; the shell hides it otherwise. `sources`: the META_ADS and GOOGLE_ADS sources from
 * PerformanceTabs' data-sources load (Google's only while the server has it switched on). `canManage`
 * (integrations.manage): a platform without an ad account chosen yet links to the choice in Connections; `onSourceChanged` reloads.
 */
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayLabel = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

export function AdsTab({ workspaceId, brandId, platform, range: days, sources: all, canManage, canSetBudgets, onSourceChanged }: { workspaceId: string; brandId: string; platform: AdBudgetPlatform; range: DateRange; sources: DataSourceDto[]; canManage: boolean; canSetBudgets: boolean; onSourceChanged: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = days;
  // An account switched off for another one (saveAdSource) no longer counts here.
  const sources = all.filter((s) => platformOf(s.kind) === platform && s.status !== "OFF");
  const range = `${rangeQuery(from, to)}&platform=${platform}`;
  // Ongoing by default; "All" adds paused, ended and removed ones that spent (the server falls back to the spend list
  // for accounts whose campaigns haven't been read yet).
  const [filter, setFilter] = useState<AdCampaignFilter>("active");
  const fetcher = useCallback(() => {
    return Promise.all([
      request<AdsSummaryDto>(`${base}/ads/summary?${range}`),
      request<AdsCampaignsDto>(`${base}/ads/campaigns?${range}&status=${filter}`),
      request<AdsDaysDto>(`${base}/ads/days?${range}`),
    ]).then(([summary, c, daysView]) => ({
      range: { from, to },
      filter,
      summary,
      campaigns: [...c.campaigns].sort((a, b) => Number(b.spend) - Number(a.spend)),
      days: daysView,
    }));
  }, [base, range, from, to, filter]);
  const { state, reload } = useLoad(fetcher);
  useReloadWhenSynced(sources, reload);
  useReloadOnFocus(reload, state);
  const campaignParam = useCampaignParam();
  // A ?campaign= link to a campaign Ongoing leaves out (paused, ended): switch to All once, so the panel gets its name
  // (review L10). Once per opened campaign, so pressing Ongoing again afterwards is respected.
  const switchedFor = useRef<string | null>(null);
  const openKey = campaignParam.open ? `${campaignParam.open.platform}|${campaignParam.open.accountId}|${campaignParam.open.campaignId}` : null;
  const loaded = state.kind === "ready" ? state.data : null;
  useEffect(() => {
    const o = campaignParam.open;
    if (!o || !loaded || loaded.filter !== "active" || switchedFor.current === openKey) return;
    switchedFor.current = openKey;
    if (!loaded.campaigns.some((c) => c.platform === o.platform && c.accountId === o.accountId && c.campaignId === o.campaignId)) setFilter("all");
  }, [openKey, loaded, campaignParam.open]);

  let body: ReactNode;
  if (state.kind === "loading") body = <PanelSkeleton count={5} line="ads" label="Loading ad results" />;
  else if (state.kind === "forbidden") body = <EmptyState icon={Megaphone} title="You can't see ad results" description="Ask a workspace owner for access." />;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else {
    // A range change keeps the last figures until the new ones land: dimmed and marked busy, never the new range's
    // label over the old figures at full ink (M6). Read against the figures' own range.
    const stale = state.data.range.from !== from || state.data.range.to !== to || state.data.filter !== filter;
    const tab = <AdsTabBody {...{ workspaceId, brandId, platform, sources, canManage, canSetBudgets, onSourceChanged, filter }} onFilter={setFilter} days={state.data.range} data={state.data} onOpenCampaign={campaignParam.show} />;
    // Always the same wrapper: adding and removing it would mount the tab again, and its live Meta read with it.
    body = <div aria-busy={stale || undefined} className={cn("transition-opacity", stale && "opacity-50")}>{tab}</div>;
  }
  return (
    <>
      {body}
      {/* Beside the body, so the tab's loading and error states never unmount an open panel. */}
      <CampaignPeek base={base} range={days} campaigns={state.kind === "ready" ? state.data.campaigns : null} open={campaignParam.open} onClose={campaignParam.close} />
    </>
  );
}

function AdsTabBody({ workspaceId, brandId, platform, days, sources, canManage, canSetBudgets, onSourceChanged, data, onOpenCampaign, filter, onFilter }: {
  workspaceId: string; brandId: string; platform: AdBudgetPlatform; days: DateRange; sources: DataSourceDto[]; canManage: boolean; canSetBudgets: boolean; onSourceChanged: () => void;
  filter: AdCampaignFilter; onFilter: (f: AdCampaignFilter) => void;
  data: { summary: AdsSummaryDto; campaigns: AdsCampaignsDto["campaigns"]; days: AdsDaysDto };
  onOpenCampaign: (c: { platform: AdBudgetPlatform; accountId: string; campaignId: string }) => void;
}) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = days;
  const range = `${rangeQuery(from, to)}&platform=${platform}`;
  const { summary, campaigns, days: daysView } = data;
  // Budgets can be set before an ad account is connected (pacing then says there is no data yet).
  const budgets = <AdBudgets base={base} month={to.slice(0, 7)} platform={platform} canEdit={canSetBudgets} />;
  if (!sources.length) {
    return (
      <div className="flex flex-col gap-4">
        <NoAdAccount workspaceId={workspaceId} brandId={brandId} platform={platform} canManage={canManage} />
        {budgets}
      </div>
    );
  }

  // Its login was disconnected: the figures held so far stay, with where to choose another above them.
  const lost = !sources.some((s) => !s.disconnected);
  const currencies = summary.totals.map((t) => t.currency).join(", ");
  const zones = [...new Set(sources.map((s) => s.reportsInZone).filter(Boolean))].join(", ");
  const empty = !summary.totals.length && !campaigns.length;
  const synced = syncLines(daysView.synced, days, sources);
  const campaignPurchases = purchasesFormat(campaigns.map((c) => c.purchases));

  return (
    <div className="flex flex-col gap-4">
      {lost ? (
        <ChooseInConnections pick={platform === "GOOGLE" ? "GOOGLE_ADS" : "META_ADS"} canManage={canManage}>The ad account behind these numbers was disconnected, so nothing new arrives.</ChooseInConnections>
      ) : null}
      <PageSection
        quiet
        id="ads"
        title={AD_PLATFORMS[platform].label}
        description={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {sources.map((s) => {
              const name = sources.length > 1 && s.label ? s.label : undefined;
              // "First sync running" rather than "Not synced yet", so it doesn't repeat the line below (S11).
              return <SyncedAt key={s.id} base={base} source={s} syncUrl={`${base}/data-sources/${AD_PLATFORMS[platform].slug}/sync`} name={name} onChanged={onSourceChanged} neverSynced="First sync running"
                problem={platform === "META" && s.lastResult?.reason === "permission" && !s.disconnected ? (sync) => <MetaAccessFix workspaceId={workspaceId} brandId={brandId} account={s.label ?? null} canManage={canManage} onSync={sync} /> : undefined} />;
            })}
            {synced.map((l) => <p key={l}>{l}</p>)}
            {empty ? null : (
              <p>
                {currencies ? `${beforeNote(summary, daysView.synced)} ${reportNote(summary) ?? `${ADS_CURRENCY_NOTE}: ${currencies}.`}` : null}
              </p>
            )}
          </div>
        }
        actions={empty ? undefined : <ExportCsvButton url={`${base}/ads/export?format=xlsx&${range}`} label="Export campaign days to Excel" filename={`${AD_PLATFORMS[platform].slug}-${from}-${to}.xlsx`} />}
      >
        {/* A first sync still running reads as that, not as a period without spend. */}
        {empty && !firstSyncRunning(daysView.synced) ? <p className="text-sm text-muted-foreground">{notSyncedFor(daysView.synced[platform], from) ? "Not synced for these dates yet." : "No ad spend in these dates."}</p> : null}
      </PageSection>
      {empty ? null : (
        <>
            <AdsTiles sets={tileSets(summary, platform)} platform={platform} />
            <AdsDaysSection days={daysView} base={base} range={days} platform={platform} />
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
        </>
      )}
      <div className="flex flex-col gap-1 px-1">
        {summary.shopRevenueOverSpend ? <p className="text-sm">{ratioLine(summary.shopRevenueOverSpend)}</p> : null}
        <p className="text-xs text-muted-foreground">
          {PLATFORM_NOTE[platform]}
          {zones ? ` Days are in the ad account's time zone (${zones}).` : null}
        </p>
      </div>
      {/* key: another account, or the same one reconnected, asks again instead of keeping the last one's answer or error. */}
      {platform === "META" ? <AdsBreakdownSections key={sources.map((s) => `${s.id}${s.disconnected ? "-" : ""}`).join()} base={base} range={days} /> : null}
      {budgets}
    </div>
  );
}

/** Nothing to show yet: where to choose the ad account. Google Ads may still have to be switched on for the app (GET connections says). */
function NoAdAccount({ workspaceId, brandId, platform, canManage }: { workspaceId: string; brandId: string; platform: AdBudgetPlatform; canManage: boolean }) {
  const google = canManage && platform === "GOOGLE";
  const fetcher = useCallback(() => settingsApi.connections(workspaceId, brandId), [workspaceId, brandId]);
  const { state, reload } = useLoad(google ? fetcher : null);
  if (google && state.kind === "loading") return <ListSkeleton label="Loading ad accounts" rows={1} />;
  if (google && state.kind === "error") return <LoadError message={state.message} onRetry={reload} />;
  if (google && state.kind === "ready" && !state.data.providers.some((p) => p.provider === "GOOGLE_ADS" && p.configured)) {
    return <EmptyState icon={Megaphone} title="Google Ads isn't available yet" description="It still has to be switched on for this app." />;
  }
  return (
    <PageSection id="ads-account" title={AD_PLATFORMS[platform].label} description={`Spend, purchases and ROAS from one ${AD_PLATFORMS[platform].label} account.`}>
      <ChooseInConnections pick={platform === "GOOGLE" ? "GOOGLE_ADS" : "META_ADS"} canManage={canManage}>
        No ad account chosen yet.{!canManage && platform === "GOOGLE" ? " It may still have to be switched on for this app." : ""}
      </ChooseInConnections>
    </PageSection>
  );
}


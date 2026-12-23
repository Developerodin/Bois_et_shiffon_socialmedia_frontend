"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Megaphone } from "lucide-react";
import { request, settingsApi } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { cn } from "@/lib/utils";
import { headlineMoney } from "@/components/data/shared";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { shownCause, SyncedAt, useReloadWhenSynced } from "@/components/data/synced-at";
import { AdBudgets, useAdBudgets } from "@/components/performance/ad-budgets";
import { campaignDays, coverNote, firstSyncRunning, noSpendText, pct, syncLines, whole } from "@/components/performance/ads-days";
import { AdsCampaignTable } from "@/components/performance/ads-campaign-table";
import { AdsBreakdownSections } from "@/components/performance/ads-breakdown";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { ReportSkeleton } from "@/components/performance/performance-skeletons";
import { useReveal } from "@/components/ui/skeleton";
import { AdsDaysSection, CampaignPeek, useCampaignParam } from "@/components/performance/ads-days-view";
import { AD_WORDS } from "@/shared";
import { ADS_AVERAGES_NOTE, COUNT_WORDS, TILE_ORDER, tileDelta, tileSets, tileValue, type TileKey, type TileSet } from "@/components/performance/ads-tiles";
import { brandApi, rangeQuery, useFirstDay, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { ADS_CURRENCY_NOTE, roas } from "@/lib/performance-summary";
import {
  AD_PLATFORMS, REPORT_CURRENCY, purchasesShown, type AdBudgetPlatform, type AdCampaignFilter, type AdsCampaignsDto, type AdsDaysDto, type AdsSummaryDto,
  type DataSourceDto,
} from "@/shared";

// ---- formatting ---------------------------------------------------------------------------------------------------

/** Purchases as people read them: whole when whole, else 1 decimal (Google's conversions are fractional). */
const purchases = (n: number | null | undefined) => (n == null ? "—" : purchasesShown(n).toLocaleString());

const PLATFORM_LIST = Object.keys(AD_PLATFORMS) as AdBudgetPlatform[];
const platformOf = (kind: string) => PLATFORM_LIST.find((p) => AD_PLATFORMS[p].kind === kind);
/**
 * The line above the totals, in Search's words (review S10): "Compared with …" when they are compared; else why not
 * (owner: no comparison against days before an account's synced history), from the day the history starts.
 */
export function beforeNote(summary: AdsSummaryDto, synced: AdsDaysDto["synced"]): string {
  const span = DAY.formatRange(new Date(`${summary.previousRange.from}T00:00:00Z`), new Date(`${summary.previousRange.to}T00:00:00Z`));
  if (!summary.previousCovered) {
    const froms = Object.values(synced).flatMap((w) => (w ? [w.from] : []));
    const from = froms.length ? froms.reduce((a, b) => (a > b ? a : b)) : null;
    if (from && from <= summary.previousRange.from) return `No comparison: Meta didn't give its numbers for some of these days or of ${span}.`;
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

/** The accounts a live read is for: another account, or the same one reconnected, changes it. */
const accountsOf = (sources: DataSourceDto[]) => sources.map((s) => `${s.id}${s.disconnected ? "-" : ""}`).join();
/** The accounts' last synced day. */
const lastSynced = (sources: DataSourceDto[]) => sources.map((s) => s.syncedThrough).filter((d): d is string => !!d).sort().at(-1) ?? null;

/** An early answer older than this isn't used: the figures failed or took too long, so the section asks for itself. */
const EARLY_FRESH_MS = 60_000;

/**
 * Meta's two live reads (reach, breakdown), started with the figures instead of after them. The sections that show
 * them mount once the figures are in and stay the owners of their loads: each asks through the returned `read`, which
 * hands over the answer already on its way for that address, once, and otherwise requests it. So the figures never wait
 * for Meta, and a refusal shows in its section only. `shown`: the range of the figures on screen, whose sections have
 * asked already. `about`: what an answer depends on besides its address; when it changes, unused answers are dropped.
 * Ceiling: a range left before its figures arrive has spent its two reads (the server keeps them 15 minutes).
 */
function useEarlyReads(base: string, { from, to }: DateRange, on: boolean, shown: DateRange | null, about: string) {
  const started = useRef(new Map<string, { at: number; answer: Promise<unknown> }>());
  const latest = useRef(shown);
  // A layout effect: before the sections' own effects, which would otherwise pick up the old account's answer.
  useLayoutEffect(() => started.current.clear(), [about]);
  useEffect(() => {
    latest.current = shown;
  });
  useEffect(() => {
    if (!on || (latest.current?.from === from && latest.current.to === to)) return;
    for (const part of ["reach", "breakdown"]) {
      const url = `${base}/ads/${part}?${rangeQuery(from, to)}`;
      const held = started.current.get(url);
      if (held && Date.now() - held.at < EARLY_FRESH_MS) continue;
      const answer = request<unknown>(url);
      answer.catch(() => undefined); // its section says so, if it is shown
      started.current.set(url, { at: Date.now(), answer });
    }
  }, [base, from, to, on]);
  return useCallback(<T,>(url: string): Promise<T> => {
    const held = started.current.get(url);
    started.current.delete(url);
    return held && Date.now() - held.at < EARLY_FRESH_MS ? (held.answer as Promise<T>) : request<T>(url);
  }, []);
}

export function AdsTab({ workspaceId, brandId, platform, range: days, sources: all, canManage, canSetBudgets, onSourceChanged, onFirstDay }: { workspaceId: string; brandId: string; platform: AdBudgetPlatform; range: DateRange; sources: DataSourceDto[]; canManage: boolean; canSetBudgets: boolean; onSourceChanged: () => void; /** Hears the first day of the platform's synced history. */ onFirstDay?: (day: string) => void }) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = days;
  // An account switched off for another one (saveAdSource) no longer counts here.
  const sources = all.filter((s) => platformOf(s.kind) === platform && s.status !== "OFF");
  const range = `${rangeQuery(from, to)}&platform=${platform}`;
  // Ongoing by default; "All" adds paused, ended and removed ones that spent (the server falls back to the spend list
  // for accounts whose campaigns haven't been read yet).
  const [filter, setFilter] = useState<AdCampaignFilter>("active");
  const figuresFetcher = useCallback(
    () => Promise.all([request<AdsSummaryDto>(`${base}/ads/summary?${range}`), request<AdsDaysDto>(`${base}/ads/days?${range}`)])
      .then(([summary, daysView]) => ({ range: { from, to }, summary, days: daysView })),
    [base, range, from, to],
  );
  // On its own: Ongoing / All changes only this list.
  const campaignsFetcher = useCallback(
    // Meta's campaigns carry their ad sets (R4); Google has none.
    () => request<AdsCampaignsDto>(`${base}/ads/campaigns?${range}&status=${filter}${platform === "META" ? "&adsets=1" : ""}`)
      .then((c) => ({ range: { from, to }, filter, campaigns: [...c.campaigns].sort((a, b) => Number(b.spend) - Number(a.spend)) })),
    [base, range, from, to, filter, platform],
  );
  // No ad account on this platform: nothing to ask the server for, so the "choose an account" view shows at once.
  const none = !sources.length;
  const { state: figures, reload: reloadFigures } = useLoad(none ? null : figuresFetcher);
  const { state: list, reload: reloadList } = useLoad(none ? null : campaignsFetcher);
  const budgetLoad = useAdBudgets(base, to.slice(0, 7));
  // After the loads above, so the figures' requests leave first. Figures that failed drop the early answers: they most likely failed
  // with them, and the sections shown after a retry would repeat that failure.
  const read = useEarlyReads(base, days, platform === "META" && !none, figures.kind === "ready" ? figures.data.range : null, `${accountsOf(sources)}|${lastSynced(sources)}|${figures.kind === "error" || list.kind === "error"}`);
  const reload = useCallback(() => {
    reloadFigures();
    reloadList();
  }, [reloadFigures, reloadList]);
  useReloadWhenSynced(sources, reload);
  useReloadOnFocus(reloadFigures, figures);
  useFirstDay(figures.kind === "ready" ? figures.data.days.synced[platform]?.from : null, onFirstDay);
  useReloadOnFocus(reloadList, list);
  const campaignParam = useCampaignParam();
  // A ?campaign= link to a campaign Ongoing leaves out (paused, ended): switch to All once, so the panel gets its name
  // (review L10). Once per opened campaign, so pressing Ongoing again afterwards is respected.
  const switchedFor = useRef<string | null>(null);
  const openKey = campaignParam.open ? `${campaignParam.open.platform}|${campaignParam.open.accountId}|${campaignParam.open.campaignId}` : null;
  const loaded = list.kind === "ready" ? list.data : null;
  useEffect(() => {
    const o = campaignParam.open;
    if (!o || !loaded || loaded.filter !== "active" || switchedFor.current === openKey) return;
    switchedFor.current = openKey;
    if (!loaded.campaigns.some((c) => c.platform === o.platform && c.accountId === o.accountId && c.campaignId === o.campaignId)) setFilter("all");
  }, [openKey, loaded, campaignParam.open]);

  const reveal = useReveal(figures.kind === "loading" || list.kind === "loading");

  let body: ReactNode;
  const failed = [figures, list].find((s) => s.kind === "error");
  if (none) {
    // As AdsTabBody's own no-account view; budgets can still be set before an account is connected.
    body = (
      <div className="flex flex-col gap-4">
        <NoAdAccount workspaceId={workspaceId} brandId={brandId} platform={platform} canManage={canManage} />
        <AdBudgets base={base} load={budgetLoad} platform={platform} canEdit={canSetBudgets} spentIn={[]} />
      </div>
    );
  } else if (figures.kind === "forbidden" || list.kind === "forbidden") body = <EmptyState icon={Megaphone} title="You can't see ad results" description="Ask a workspace owner for access." />;
  else if (failed?.kind === "error") body = <LoadError message={failed.message} onRetry={reload} />;
  else if (figures.kind !== "ready" || list.kind !== "ready") body = <ReportSkeleton view={platform === "GOOGLE" ? "google-ads" : "ads"} />;
  else {
    // A range change keeps the last figures until the new ones land: dimmed and marked busy, never the new range's
    // label over the old figures at full ink (M6). Read against the figures' own range.
    const stale = [figures.data.range, list.data.range].some((r) => r.from !== from || r.to !== to) || list.data.filter !== filter;
    const tab = <AdsTabBody {...{ workspaceId, brandId, platform, sources, canManage, canSetBudgets, budgetLoad, onSourceChanged, filter, read }} onFilter={setFilter} days={figures.data.range} data={{ ...figures.data, campaigns: list.data.campaigns }} onOpenCampaign={campaignParam.show} />;
    // Always the same wrapper: adding and removing it would mount the tab again, and its live Meta read with it.
    body = <div aria-busy={stale || undefined} className={cn("transition-opacity", stale && "opacity-50", reveal)}>{tab}</div>;
  }
  return (
    <>
      {body}
      {/* Beside the body, so the tab's loading and error states never unmount an open panel. */}
      <CampaignPeek base={base} range={days} campaigns={loaded?.campaigns ?? null} open={campaignParam.open} onClose={campaignParam.close} canManage={canManage} />
    </>
  );
}

function AdsTabBody({ workspaceId, brandId, platform, days, sources, canManage, canSetBudgets, budgetLoad, onSourceChanged, data, onOpenCampaign, filter, onFilter, read }: {
  workspaceId: string; brandId: string; platform: AdBudgetPlatform; days: DateRange; sources: DataSourceDto[]; canManage: boolean; canSetBudgets: boolean; budgetLoad: ReturnType<typeof useAdBudgets>; onSourceChanged: () => void;
  filter: AdCampaignFilter; onFilter: (f: AdCampaignFilter) => void;
  data: { summary: AdsSummaryDto; campaigns: AdsCampaignsDto["campaigns"]; days: AdsDaysDto };
  onOpenCampaign: (c: { platform: AdBudgetPlatform; accountId: string; campaignId: string }) => void;
  read: <T>(url: string) => Promise<T>;
}) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = days;
  const range = `${rangeQuery(from, to)}&platform=${platform}`;
  const { summary, campaigns, days: daysView } = data;
  // Budgets can be set before an ad account is connected (pacing then says there is no data yet).
  const budgets = <AdBudgets base={base} load={budgetLoad} platform={platform} canEdit={canSetBudgets} spentIn={summary.totals.map((t) => t.currency)} />;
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
  const empty = !summary.totals.length && !campaigns.length;
  const synced = syncLines(daysView.synced, days, sources);
  const cover = coverNote(daysView.synced[platform], platform, days);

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
              return <SyncedAt key={s.id} base={base} source={s} syncUrl={`${base}/data-sources/${AD_PLATFORMS[platform].slug}/sync`} name={name} canManage={canManage} onChanged={onSourceChanged} neverSynced="First sync running" />;
            })}
            {synced.map((l) => <p key={l}>{l}</p>)}
            {empty ? null : (
              <p>
                {currencies ? `${cover ? "" : `${beforeNote(summary, daysView.synced)} `}${reportNote(summary) ?? `${ADS_CURRENCY_NOTE}: ${currencies}.`}` : null}
              </p>
            )}
          </div>
        }
        actions={empty ? undefined : <ExportCsvButton url={`${base}/ads/export?format=xlsx&${range}`} label="Export campaign days to Excel" filename={`${AD_PLATFORMS[platform].slug}-${from}-${to}.xlsx`} />}
      >
        {/* A first sync still running reads as that, not as a period without spend. Live campaigns without spend still list below. */}
        {!summary.totals.length && !firstSyncRunning(daysView.synced) ? <p className="text-sm text-muted-foreground">{noSpendText(daysView.synced[platform], platform, days)}</p> : null}
      </PageSection>
      {cover ? <Notice>{cover}</Notice> : null}
      {empty ? null : (
        <>
            <AdsTiles sets={tileSets(summary, platform)} platform={platform} />
            <AdsDaysSection days={daysView} base={base} range={days} platform={platform} />
            <AdsCampaignTable base={base} platform={platform} range={days} syncedThrough={lastSynced(sources)} read={read} campaigns={campaigns} filter={filter} onFilter={onFilter} onOpenCampaign={onOpenCampaign} />
        </>
      )}
      {/* key: another account, or the same one reconnected, asks again instead of keeping the last one's answer or error. */}
      {platform === "META" ? <AdsBreakdownSections key={accountsOf(sources)} base={base} read={read} range={days} canManage={canManage} said={sources.map(shownCause).find(Boolean)} /> : null}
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


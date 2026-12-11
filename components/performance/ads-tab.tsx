"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { errorMessage, request, settingsApi, type Connection } from "@/components/settings/api";
import { ListSkeleton, LoadError, selectClass, useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { PageSection } from "@/components/ui/page-section";
import { cn } from "@/lib/utils";
import { headlineMoney, money, Stat } from "@/components/data/shared";
import { SyncedAt, useReloadWhenSynced } from "@/components/data/synced-at";
import { AdBudgets } from "@/components/performance/ad-budgets";
import { firstSyncRunning, notSyncedFor, purchasesFormat, syncLines } from "@/components/performance/ads-days";
import { ScrollTable } from "@/components/ui/scroll-table";
import { AdsBreakdownSections } from "@/components/performance/ads-breakdown";
import { AdsDaysSection, CampaignPeek, useCampaignParam } from "@/components/performance/ads-days-view";
import { brandApi, change, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { ADS_CURRENCY_NOTE, roas } from "@/lib/performance-summary";
import {
  AD_PLATFORMS, adAccountShown, purchasesShown, type AdBudgetPlatform, type AdsCampaignsDto, type AdsDaysDto, type AdsEuros, type AdsSummaryDto, type AdsTotals, type ChooseGoogleAdAccountBody,
  type ChooseMetaAdAccountBody, type DataSourceDto, type GoogleAdAccountsDto, type MetaAdAccountsDto, type ShopRevenueOverSpend,
} from "@/shared";

// ---- formatting ---------------------------------------------------------------------------------------------------

const whole = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString());

const num = (v: string | number | null | undefined) => (v == null ? null : Number(v));
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
/** Purchases as people read them: whole when whole, else 1 decimal (Google's conversions are fractional). */
const purchases = (n: number | null | undefined) => (n == null ? "—" : purchasesShown(n).toLocaleString());

const PLATFORM_LIST = Object.keys(AD_PLATFORMS) as AdBudgetPlatform[];
const platformOf = (kind: string) => PLATFORM_LIST.find((p) => AD_PLATFORMS[p].kind === kind);
/** The footnote line for each connected platform: how its purchases are counted. */
export const PLATFORM_NOTE: Record<AdBudgetPlatform, string> = {
  META: "Meta Ads: purchases, purchase value and ROAS are as Meta reports them, with Ads Manager’s default attribution.",
  GOOGLE: "Google Ads: purchases are conversions in the Purchase category only, as Google attributes them, so they can be fractional and keep growing for up to 30 days.",
};
/**
 * The line above the totals, in Search's words (review S10): "Compared with …" when any total is compared (and a word
 * when only some platforms are); else why nothing is (owner: no comparison against days before an account's synced
 * history), from the day the history covers every synced platform.
 */
export function beforeNote(summary: AdsSummaryDto, synced: AdsDaysDto["synced"]): string {
  const span = DAY.formatRange(new Date(`${summary.previousRange.from}T00:00:00Z`), new Date(`${summary.previousRange.to}T00:00:00Z`));
  const anyCompared = summary.previousCovered || (summary.byPlatform ?? []).some((b) => b.previousCovered);
  if (!anyCompared) {
    const froms = Object.values(synced).flatMap((w) => (w ? [w.from] : []));
    const from = froms.length ? froms.reduce((a, b) => (a > b ? a : b)) : null;
    return from ? `Ad data from ${dayLabel(from)}, so there's no comparison with ${span}.` : `No comparison: ${span} is before the synced ad history.`;
  }
  return `Compared with ${span}.${summary.previousCovered ? "" : " Totals that start before an account's synced history aren't compared."}`;
}
export const adsTitle = (platforms: AdBudgetPlatform[]) => (platforms.length === 1 ? AD_PLATFORMS[platforms[0]].label : "Meta and Google Ads");
/** How the euro amounts were made. */
export function eurosNote(euros: AdsEuros[]): string {
  const old = euros.flatMap((e) => (e.staleRateFrom ? [e.staleRateFrom] : [])).sort()[0];
  return `Euro amounts are approximate: each day's spend at that day's European Central Bank rate.${old ? ` Some use a rate from ${dayLabel(old)}.` : ""}`;
}
/** The per-platform totals under the combined ones: only with two platforms (one platform's would repeat them). */
export const platformSplit = (summary: AdsSummaryDto) => ((summary.byPlatform ?? []).length > 1 ? summary.byPlatform : []);

/** `compare` false: the previous period starts before the synced history, so no "was" figures (owner). */
function Totals({ now, prev, compare, euros }: { now: AdsTotals; prev: AdsTotals | undefined; compare: boolean; euros?: AdsEuros }) {
  const c = now.currency;
  const eur = (v: string | null | undefined) => (v == null ? undefined : Number(v).toLocaleString(undefined, { style: "currency", currency: "EUR", maximumFractionDigits: 0 }));
  const was = <T,>(v: T) => (compare ? v : undefined);
  return (
    // On a phone the figures step down to text-xl so "US$1,401.30" fits its half; min-w-0 and wrap-anywhere only as
    // the last resort, never running into the next figure (S12).
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/40 px-4 py-3 [overflow-wrap:anywhere] max-sm:[&_.text-2xl]:text-xl sm:grid-cols-3 lg:grid-cols-5 [&>*]:min-w-0">
      <Stat label="Spend" value={headlineMoney(now.spend, c)} about={eur(euros?.spend)} before={was(headlineMoney(prev?.spend, c))} delta={was(change(num(now.spend), num(prev?.spend)))} />
      <Stat label="Purchases" value={purchases(now.purchases)} before={was(purchases(prev?.purchases))} delta={was(change(now.purchases, num(prev?.purchases)))} />
      <Stat label="Purchase value" value={headlineMoney(now.purchaseValue, c)} about={eur(euros?.purchaseValue)} before={was(headlineMoney(prev?.purchaseValue, c))} delta={was(change(num(now.purchaseValue), num(prev?.purchaseValue)))} />
      <Stat label="ROAS" value={roas(now.roas)} before={was(roas(prev?.roas))} delta={was(change(now.roas, prev?.roas ?? null))} />
      <Stat label="Cost per purchase" value={headlineMoney(now.costPerPurchase, c)} about={eur(euros?.costPerPurchase)} before={was(headlineMoney(prev?.costPerPurchase, c))} delta={was(change(num(now.costPerPurchase), num(prev?.costPerPurchase)))} />
    </div>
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
  return `Shop revenue ÷ ad spend: ${r.ratio.toFixed(2)}× (net sales without VAT ÷ spend in ${r.currency}; Shopify days and ad account days may differ by a few hours).${stale}`;
}

// ---- the tab ------------------------------------------------------------------------------------------------------

/**
 * One platform's ad spend and results (Meta Ads or Google Ads, each its own tab) for the range ("YYYY-MM-DD"), per currency,
 * per day (the spend and ROAS pair and the Days table) and per campaign; a campaign opens its days in a side panel
 * (`?campaign=`). Connected ad accounts only, each platform up to its own synced day. ads.read; the shell hides it otherwise. `sources`: the META_ADS and GOOGLE_ADS sources from
 * PerformanceTabs' data-sources load (Google's only while the server has it switched on). `canManage`
 * (integrations.manage): a platform without an ad account chosen yet gets its picker; `onSourceChanged` reloads.
 */
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayLabel = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

export function AdsTab({ workspaceId, brandId, platform, range: days, sources: all, canManage, canSetBudgets, onSourceChanged }: { workspaceId: string; brandId: string; platform: AdBudgetPlatform; range: DateRange; sources: DataSourceDto[]; canManage: boolean; canSetBudgets: boolean; onSourceChanged: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = days;
  const sources = all.filter((s) => platformOf(s.kind) === platform);
  const range = `${rangeQuery(from, to)}&platform=${platform}`;
  const fetcher = useCallback(
    () =>
      Promise.all([
        request<AdsSummaryDto>(`${base}/ads/summary?${range}`),
        request<AdsCampaignsDto>(`${base}/ads/campaigns?${range}`),
        request<AdsDaysDto>(`${base}/ads/days?${range}`),
      ]).then(([summary, c, daysView]) => ({
        range: { from, to },
        summary,
        campaigns: [...c.campaigns].sort((a, b) => Number(b.spend) - Number(a.spend)),
        days: daysView,
      })),
    [base, range, from, to],
  );
  const { state, reload } = useLoad(fetcher);
  useReloadWhenSynced(sources, reload);
  useReloadOnFocus(reload, state);
  const campaignParam = useCampaignParam();

  let body: ReactNode;
  if (state.kind === "loading") body = <ListSkeleton label="Loading ad results" />;
  else if (state.kind === "forbidden") body = <EmptyState icon={Megaphone} title="You can't see ad results" description="Ask a workspace owner for access." />;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else {
    // A range change keeps the last figures until the new ones land: dimmed and marked busy, never the new range's
    // label over the old figures at full ink (M6). Read against the figures' own range.
    const stale = state.data.range.from !== from || state.data.range.to !== to;
    const tab = <AdsTabBody {...{ workspaceId, brandId, platform, sources, canManage, canSetBudgets, onSourceChanged }} days={state.data.range} data={state.data} onOpenCampaign={campaignParam.show} />;
    body = stale ? <div aria-busy="true" className="opacity-50 transition-opacity">{tab}</div> : tab;
  }
  return (
    <>
      {body}
      {/* Beside the body, so the tab's loading and error states never unmount an open panel. */}
      <CampaignPeek base={base} range={days} campaigns={state.kind === "ready" ? state.data.campaigns : null} open={campaignParam.open} onClose={campaignParam.close} />
    </>
  );
}

function AdsTabBody({ workspaceId, brandId, platform, days, sources, canManage, canSetBudgets, onSourceChanged, data, onOpenCampaign }: {
  workspaceId: string; brandId: string; platform: AdBudgetPlatform; days: DateRange; sources: DataSourceDto[]; canManage: boolean; canSetBudgets: boolean; onSourceChanged: () => void;
  data: { summary: AdsSummaryDto; campaigns: AdsCampaignsDto["campaigns"]; days: AdsDaysDto };
  onOpenCampaign: (c: { platform: AdBudgetPlatform; accountId: string; campaignId: string }) => void;
}) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = days;
  const range = `${rangeQuery(from, to)}&platform=${platform}`;
  const { summary, campaigns, days: daysView } = data;
  // Budgets can be set before an ad account is connected (pacing then says there is no data yet).
  const budgets = <AdBudgets base={base} month={to.slice(0, 7)} platform={platform} canEdit={canSetBudgets} />;
  const platforms = PLATFORM_LIST.filter((p) => sources.some((s) => platformOf(s.kind) === p));
  if (!sources.length) {
    return (
      <div className="flex flex-col gap-4">
        {canManage ? (
          <AdPicker workspaceId={workspaceId} brandId={brandId} platform={platform} onSaved={onSourceChanged} />
        ) : (
          <EmptyState icon={Megaphone} title={`No ${AD_PLATFORMS[platform].label} account connected`} description="Ask a workspace owner to connect one to see spend, purchases and ROAS here." />
        )}
        {budgets}
      </div>
    );
  }

  // Its login was disconnected: the figures held so far stay, with the choice of another account above them.
  const lost = !sources.some((s) => s.status !== "OFF" && !s.disconnected);
  const currencies = summary.totals.map((t) => t.currency).join(", ");
  const zones = (p: AdBudgetPlatform) => [...new Set(sources.filter((s) => platformOf(s.kind) === p).map((s) => s.reportsInZone).filter(Boolean))].join(", ");
  const empty = !summary.totals.length && !campaigns.length;
  const split = platformSplit(summary);
  const synced = syncLines(daysView.synced, days, sources);
  const campaignPurchases = purchasesFormat(campaigns.map((c) => c.purchases));

  return (
    <div className="flex flex-col gap-4">
      {lost ? (
        <>
          <p className="text-sm text-muted-foreground">The ad account behind these numbers was disconnected, so nothing new arrives. {canManage ? "Choose another account below, or reconnect it in Connections." : "Ask a workspace owner to reconnect it."}</p>
          {canManage ? <AdPicker workspaceId={workspaceId} brandId={brandId} platform={platform} onSaved={onSourceChanged} /> : null}
        </>
      ) : null}
      <PageSection
        id="ads"
        title={adsTitle(platforms)}
        description={currencies ? `${ADS_CURRENCY_NOTE}: ${currencies}.` : undefined}
        actions={empty ? undefined : <ExportCsvButton url={`${base}/ads/export?format=xlsx&${range}`} label="Export campaign days to Excel" filename={`${AD_PLATFORMS[platform].slug}-${from}-${to}.xlsx`} />}
        className="flex flex-col gap-4"
      >
        {sources.map((s) => {
          const p = AD_PLATFORMS[platformOf(s.kind) ?? "META"];
          // Named by platform once there are two (and by account when a platform has several).
          const name = platforms.length > 1 ? `${p.label}${s.label ? ` (${s.label})` : ""}` : sources.length > 1 && s.label ? s.label : undefined;
          // "First sync running" rather than "Not synced yet", so it doesn't repeat the line below (S11).
          return <SyncedAt key={s.id} base={base} source={s} syncUrl={`${base}/data-sources/${p.slug}/sync`} name={name} onChanged={onSourceChanged} neverSynced="First sync running" />;
        })}
        {synced.length ? (
          <div className="flex flex-col gap-0.5 text-sm text-muted-foreground">{synced.map((l) => <p key={l}>{l}</p>)}</div>
        ) : null}
        {empty ? (
          // A first sync still running reads as that, not as a period without spend.
          firstSyncRunning(daysView.synced) ? null : <p className="text-sm text-muted-foreground">No ad spend in these dates.</p>
        ) : (
          <>
            {currencies ? <p className="-mb-2 text-xs text-muted-foreground">{beforeNote(summary, daysView.synced)}</p> : null}
            {summary.totals.map((t) => (
              <Totals key={t.currency} now={t} prev={summary.previous.find((p) => p.currency === t.currency)} compare={summary.previousCovered} euros={summary.euros?.find((e) => e.currency === t.currency)} />
            ))}
            {summary.euros?.length ? <p className="-mt-2 text-xs text-muted-foreground">{eurosNote(summary.euros)}</p> : null}
            {split.map((b) => (
              <div key={b.platform} className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">{AD_PLATFORMS[b.platform].label}</h3>
                {b.totals.length ? (
                  b.totals.map((t) => <Totals key={t.currency} now={t} prev={b.previous.find((p) => p.currency === t.currency)} compare={b.previousCovered} />)
                ) : (
                  // Synced only up to a day before the range (stalled), or still in its first sync: not a period without spend (review L1).
                  <p className="text-sm text-muted-foreground">{notSyncedFor(daysView.synced[b.platform], from) ? "Not synced for these dates yet." : "No spend in these dates."}</p>
                )}
              </div>
            ))}
            <AdsDaysSection days={daysView} base={base} range={days} platform={platform} />
            {campaigns.length ? (
              <section aria-labelledby="ads-campaigns-head" className="mt-2 flex flex-col gap-1.5">
              <h3 id="ads-campaigns-head" className="text-sm font-medium">Campaigns</h3>
              <div className="-mx-5">
              <ScrollTable label="Campaigns table, scrolls">
                {() => (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs text-muted-foreground">
                    <tr className="[&>th]:whitespace-nowrap">
                      <th scope="col" className="px-5 py-2.5 font-medium">Campaign</th>
                      {platforms.length > 1 ? <th scope="col" className="px-3 py-2.5 font-medium">Platform</th> : null}
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Spend</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Purchases</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Purchase value</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">ROAS</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Cost per purchase</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Clicks</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">CTR</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">CPC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {campaigns.map((c) => (
                      <tr key={`${c.platform}:${c.accountId}:${c.campaignId}:${c.currency}`}>
                        <td className="max-w-72 px-5 py-2.5 font-medium">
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
                        {platforms.length > 1 ? <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{AD_PLATFORMS[c.platform].label}</td> : null}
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
                )}
              </ScrollTable>
              </div>
              </section>
            ) : null}
          </>
        )}
        {summary.shopRevenueOverSpend ? <p className="text-sm">{ratioLine(summary.shopRevenueOverSpend)}</p> : null}
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          {platforms.map((p) => (
            <p key={p}>
              {PLATFORM_NOTE[p]}
              {zones(p) ? ` Days are in the ad account's time zone (${zones(p)}).` : null}
            </p>
          ))}
        </div>
      </PageSection>
      {platform === "META" ? <AdsBreakdownSections base={base} range={days} /> : null}
      {budgets}
    </div>
  );
}

/**
 * The platform's ad account picker, for people who manage connections: the brand's logins and whether Google Ads is
 * switched on come from GET connections.
 */
function AdPicker({ workspaceId, brandId, platform, onSaved }: { workspaceId: string; brandId: string; platform: AdBudgetPlatform; onSaved: () => void }) {
  const fetcher = useCallback(() => settingsApi.connections(workspaceId, brandId), [workspaceId, brandId]);
  const { state, reload } = useLoad(fetcher);
  if (state.kind === "loading") return <ListSkeleton label="Loading ad accounts" rows={1} />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t choose the ad account.</p>;
  if (state.kind === "error") return <LoadError message={state.message} onRetry={reload} />;
  const active = (provider: Connection["provider"]) => state.data.connections.filter((c) => c.provider === provider && c.status === "ACTIVE");
  if (platform === "META") {
    return (
      <PageSection id="ads-account" title={AD_PLATFORMS.META.label} description="Spend, purchases and ROAS from one Meta ad account.">
        <MetaAdAccountPicker workspaceId={workspaceId} brandId={brandId} accounts={active("META_ADS")} onSaved={onSaved} />
      </PageSection>
    );
  }
  if (!state.data.providers.some((p) => p.provider === "GOOGLE_ADS" && p.configured)) {
    return <EmptyState icon={Megaphone} title="Google Ads isn't available yet" description="It still has to be switched on for this app." />;
  }
  return (
    <PageSection id="google-ads-account" title={AD_PLATFORMS.GOOGLE.label} description="Spend, purchases and ROAS from one Google Ads account.">
      <GoogleAdsPicker workspaceId={workspaceId} brandId={brandId} logins={active("GOOGLE_ADS")} onSaved={onSaved} />
    </PageSection>
  );
}

/**
 * Owners choose which connected Meta ad account (one connection per account) feeds the tab. GET meta-ads/accounts
 * reads Meta's live list so the choice shows its currency and zone, or that it is no longer readable; PUT data-sources/meta-ads checks it
 * again. 409 (reconnect, not readable) and 429 (too many tries) show the server's message.
 */
function MetaAdAccountPicker({ workspaceId, brandId, accounts, onSaved }: { workspaceId: string; brandId: string; accounts: Connection[]; onSaved: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const [picked, setPicked] = useState("");
  const [live, setLive] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!accounts.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Connect a Meta ad account first. <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Open Connections</Link>
      </p>
    );
  }

  const pick = async (id: string) => {
    setPicked(id);
    setLive(null);
    setError("");
    if (!id) return;
    try {
      // The login can read several accounts; the connection is one of them (`connectionAccountId`).
      const d = await request<MetaAdAccountsDto>(`${base}/meta-ads/accounts?connectionId=${encodeURIComponent(id)}`);
      const a = d.accounts.find((x) => x.id === d.connectionAccountId);
      setLive({ id, text: a ? `Reports in ${a.currency}, ${a.timeZone} days.` : "Meta doesn't list this account as active any more." });
    } catch (e) {
      setError(errorMessage(e, "Couldn't read the ad accounts. Try again."));
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await request<{ source: DataSourceDto }>(`${base}/data-sources/${AD_PLATFORMS.META.slug}`, { method: "PUT", body: JSON.stringify({ connectionId: picked } satisfies ChooseMetaAdAccountBody) });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Couldn't choose the ad account. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="ads-account-pick" className="text-sm font-medium">Ad account</label>
      <div className="flex flex-wrap items-center gap-2">
        <select id="ads-account-pick" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={picked} onChange={(e) => void pick(e.target.value)}>
          <option value="">Pick an ad account</option>
          {accounts.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
        </select>
        <Button size="sm" disabled={busy || !picked} onClick={() => void save()}>{busy ? "Saving…" : "Use this account"}</Button>
      </div>
      {live?.id === picked ? <p className="text-xs text-muted-foreground">{live.text}</p> : null}
      <p className="text-xs text-muted-foreground">The first sync reads the last 180 days.</p>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/**
 * Owners choose one Google Ads account for the brand: a connected Google login, then one of the accounts it reaches
 * (GET google-ads/accounts, cached on the server for 10 minutes; "Refresh list" sends refresh=1, which the server
 * honours once the list is a minute old), then Save (PUT data-sources/google-ads). An answer for a login picked
 * earlier is dropped when a later pick's lands first. The server's own messages (not set up yet, too many accounts,
 * reconnect, too many tries) are shown as given.
 */
export function GoogleAdsPicker({ workspaceId, brandId, logins, onSaved }: { workspaceId: string; brandId: string; logins: Connection[]; onSaved: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const [login, setLogin] = useState("");
  const [list, setList] = useState<GoogleAdAccountsDto["accounts"] | null>(null);
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const asked = useRef(0);

  if (!logins.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Connect a Google Ads login first. <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Open Connections</Link>
      </p>
    );
  }

  const read = async (id: string, refresh = false) => {
    const mine = ++asked.current;
    setLogin(id);
    setAccount("");
    setError("");
    if (!refresh) setList(null);
    if (!id) return;
    setLoading(true);
    try {
      const d = await request<GoogleAdAccountsDto>(`${base}/google-ads/accounts?connectionId=${encodeURIComponent(id)}${refresh ? "&refresh=1" : ""}`);
      if (mine === asked.current) setList(d.accounts);
    } catch (e) {
      if (mine === asked.current) setError(errorMessage(e, "Couldn't read the Google Ads accounts. Try again."));
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await request<{ source: DataSourceDto }>(`${base}/data-sources/${AD_PLATFORMS.GOOGLE.slug}`, {
        method: "PUT",
        body: JSON.stringify({ connectionId: login, customerId: account } satisfies ChooseGoogleAdAccountBody),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Couldn't choose the Google Ads account. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="google-ads-login" className="text-sm font-medium">Google login</label>
      <select id="google-ads-login" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={login} onChange={(e) => void read(e.target.value)}>
        <option value="">Pick a login</option>
        {logins.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
      </select>
      {loading && !list ? <ListSkeleton label="Loading Google Ads accounts" rows={1} /> : null}
      {list ? (
        list.length ? (
          <>
            <label htmlFor="google-ads-account" className="text-sm font-medium">Ad account</label>
            <div className="flex flex-wrap items-center gap-2">
              <select id="google-ads-account" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value="">Pick an ad account</option>
                {list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {googleAccountLabel(a)}
                  </option>
                ))}
              </select>
              <Button size="sm" disabled={busy || !account} onClick={() => void save()}>{busy ? "Saving…" : "Use this account"}</Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This login reaches no active Google Ads account.</p>
        )
      ) : null}
      {list ? (
        <Button size="sm" variant="ghost" className="self-start" disabled={loading} onClick={() => void read(login, true)}>
          {loading ? "Refreshing…" : "Refresh list"}
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">The first sync reads the last 180 days.</p>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/** One Google Ads account in the picker: name, id, currency, zone, the manager it is reached through, test. */
export function googleAccountLabel(a: GoogleAdAccountsDto["accounts"][number]): string {
  const via = a.viaManager ? `, via manager ${adAccountShown("GOOGLE", a.viaManager)}` : "";
  return `${a.name || "Unnamed"} (${adAccountShown("GOOGLE", a.id)}), ${a.currency}, ${a.timeZone}${via}${a.testAccount ? ", test account" : ""}`;
}

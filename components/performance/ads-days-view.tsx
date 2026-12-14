"use client";

import { Megaphone } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DayStack, type StackPlot } from "@/components/data/day-stack";
import { headlineMoney, money, Stat } from "@/components/data/shared";
import { averageMoney, COUNT, moneyFormat, percentFormat, PURCHASES, TIMES, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import { ChartCard, TrendPanel } from "@/components/data/trend-panel";
import { campaignParam, campaignQuery, closeHow, parseCampaignParam, partialKey, partialNote, partialShort, pickCurrency, purchasesFormat, roasPartialName, syncedFrom, tableRows, withoutCampaign, type CampaignRef } from "@/components/performance/ads-days";
import { CampaignTargeting } from "@/components/performance/ads-targeting";
import { AD_WORDS } from "@/components/performance/ad-words";
import { request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { ScrollTable } from "@/components/ui/scroll-table";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Peek, PeekSlot } from "@/components/workspace/peek";
import { usePeek, type PeekBase } from "@/components/workspace/use-peek";
import { rangeQuery, type DateRange } from "@/lib/data-api";
import { roas } from "@/lib/performance-summary";
import { AD_PLATFORMS, purchasesShown, type AdBudgetPlatform, type AdsCampaignDto, type AdsDaysCurrency, type AdsDaysDto, type AdsFigures } from "@/shared";

const whole = (n: number) => n.toLocaleString();
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
const purchases = (n: number) => purchasesShown(n).toLocaleString();
const DAY = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const DAY_NO_YEAR = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** The year only when the rows span more than one, so the pinned day column stays narrow on a phone. */
const dayText = (d: string, withYear: boolean) => (withYear ? DAY : DAY_NO_YEAR).format(new Date(`${d}T00:00:00Z`));

/** The currency switch: only when there are several; client side, no refetch. */
function CurrencySwitch({ days, value, onChange, name }: { days: AdsDaysDto; value: string; onChange: (c: string) => void; name: string }) {
  if (days.currencies.length < 2) return null;
  return <SegmentedRadios size="sm" label="Currency" name={name} value={value} onChange={onChange} options={days.currencies.map((c) => ({ value: c.currency, label: c.currency }))} />;
}

/**
 * The Days table's columns after the day, in the owner's order: spend, ROAS, then CTR, CPC and CPM, then the rest.
 * `purchases`: the column's formatter (one decimal on every row when any is fractional, S9).
 */
const DAY_COLUMNS: { label: string; cell: (f: AdsFigures, cur: string, purchases: (n: number) => string) => string }[] = [
  { label: "Spend", cell: (f, c) => money(f.spend, c) },
  { label: "ROAS", cell: (f) => roas(f.roas) },
  { label: "CTR", cell: (f) => pct(f.ctr) },
  { label: "CPC", cell: (f, c) => money(f.cpc, c) },
  { label: "CPM", cell: (f, c) => money(f.cpm, c) },
  { label: "Purchases", cell: (f, _c, p) => p(f.purchases) },
  { label: "Purchase value", cell: (f, c) => money(f.purchaseValue, c) },
  { label: "Cost per purchase", cell: (f, c) => money(f.costPerPurchase, c) },
  { label: "Impressions", cell: (f) => whole(f.impressions) },
  { label: "Clicks", cell: (f) => whole(f.clicks) },
];

/**
 * The Days table (B3): one row per synced day, newest first, in one currency (named in the caption), Meta and Google
 * added (N1); weeks instead when the chart draws weeks (owner, past 92 days; the export stays daily). A partial row
 * carries a "Partial" tag and a short reason on one line ("not all synced", a cut week's "3 days"; the full sentence in
 * its title and the chart's readout, N3; the export's Note comes from the server and still says "not synced"). Numbers right-aligned and tabular. Its own scroll past
 * ~12 rows with the header row sticky; sideways with the day column pinned, a fade on the right edge while there is
 * more, and a shadow on the pinned column once scrolled.
 */
export function DaysTable({ c, surface = "card" }: { c: AdsDaysCurrency; /** What the table sits on: the pinned and sticky cells must match it. */ surface?: "card" | "background" }) {
  const rows = tableRows(c);
  const weekly = !!c.weeks;
  const cur = c.currency;
  const years = new Set(rows.map((d) => d.day.slice(0, 4)));
  const bg = surface === "card" ? "bg-card" : "bg-background";
  const fmt = purchasesFormat(rows.map((d) => d.figures!.purchases));
  return (
    <div className="-mx-5 max-sm:-mx-3">
      <p className="px-5 pb-1.5 text-xs text-muted-foreground max-sm:px-3">
        Amounts in {cur} · {weekly ? "Monday-to-Sunday weeks, newest first" : "newest day first"}{years.size === 1 ? ` · ${[...years][0]}` : ""}
      </p>
      <ScrollTable label={weekly ? "Weeks table, scrolls" : "Days table, scrolls"} surface={surface} className="max-h-[28rem] overscroll-x-contain">
        {(scrolled) => {
          const pin = `sticky left-0 ${bg} ${scrolled ? "shadow-[1px_0_0_var(--border),4px_0_6px_-4px_rgb(0_0_0/0.12)]" : "shadow-[1px_0_0_var(--border)]"}`;
          return (
            <table className="w-full min-w-[56rem] text-left text-sm">
              <thead className={`sticky top-0 z-20 ${bg} text-xs text-muted-foreground shadow-[0_1px_0_var(--border)]`}>
                <tr>
                  <th scope="col" className={`${pin} z-30 min-w-[11rem] px-5 py-2.5 font-medium max-sm:px-3`}>{weekly ? "Week" : "Day"}</th>
                  {DAY_COLUMNS.map((col) => (
                    <th key={col.label} scope="col" className="whitespace-nowrap px-3 py-2.5 text-right font-medium">{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((d) => {
                  const short = partialShort(d);
                  return (
                    <tr key={d.day}>
                      <th scope="row" className={`${pin} z-10 min-w-[11rem] whitespace-nowrap px-5 py-2.5 text-left font-medium max-sm:px-3`}>
                        {weekly ? "Week of " : ""}{dayText(d.day, years.size > 1)}
                        {short ? (
                          // One line beside the day from sm; under it on a phone, so the pinned column stays 11rem wide.
                          <span className="ml-2 inline-flex items-center gap-1.5 text-xs font-normal text-muted-foreground max-sm:ml-0 max-sm:mt-0.5 max-sm:flex" title={d.state === "partial" ? partialNote(d.missing) : undefined}>
                            <span className="rounded-sm border border-border px-1 text-xs font-medium">Partial</span>
                            {short}
                          </span>
                        ) : null}
                      </th>
                      {DAY_COLUMNS.map((col) => (
                        <td key={col.label} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{col.cell(d.figures!, cur, fmt)}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          );
        }}
      </ScrollTable>
    </div>
  );
}

/** The figures the big chart's buttons offer; the other five are a press away on their small charts. */
const MAIN = ["spend", "purchases", "purchaseValue", "roas", "costPerPurchase"];

/** One currency's days (or weeks, when the server sends them) as the trend charts draw them: all ten figures. */
export function adsTrend(c: AdsDaysCurrency): { days: TrendDay[]; figures: TrendFigure[]; weekly: boolean } {
  const list: (AdsDaysCurrency["days"][number] & { days?: number })[] = c.weeks ?? c.days;
  const cur = c.currency;
  const t = c.totals;
  const of = (v: (f: AdsFigures) => string | number | null) => list.map((d) => { const x = d.figures ? v(d.figures) : null; return x === null ? null : Number(x); });
  const average = (v: string | null) => (v === null ? "—" : `${headlineMoney(v, cur)} on average`);
  return {
    weekly: !!c.weeks,
    days: list.map((d) => ({ day: d.day, days: d.days, partial: d.state === "partial" ? partialNote(d.missing) : null, missing: d.figures ? "None" : "Not synced yet", read: !!d.figures })),
    figures: [
      { key: "spend", label: AD_WORDS.spend, values: of((f) => f.spend), total: `${headlineMoney(t.spend, cur)} in all`, ...moneyFormat(cur) },
      { key: "purchases", label: AD_WORDS.purchases, values: of((f) => f.purchases), total: `${purchases(t.purchases)} in all`, ...PURCHASES },
      { key: "purchaseValue", label: AD_WORDS.purchaseValue, values: of((f) => f.purchaseValue), total: `${headlineMoney(t.purchaseValue, cur)} in all`, ...moneyFormat(cur) },
      { key: "roas", label: AD_WORDS.roas, values: of((f) => f.roas), total: `${roas(t.roas)} overall`, ...TIMES },
      { key: "costPerPurchase", label: AD_WORDS.costPerPurchase, values: of((f) => f.costPerPurchase), total: average(t.costPerPurchase), ...averageMoney(cur) },
      { key: "impressions", label: AD_WORDS.impressions, values: of((f) => f.impressions), total: `${whole(t.impressions)} in all`, ...COUNT },
      { key: "clicks", label: AD_WORDS.clicks, values: of((f) => f.clicks), total: `${whole(t.clicks)} in all`, ...COUNT },
      { key: "ctr", label: AD_WORDS.ctr, values: of((f) => f.ctr), total: `${pct(t.ctr)} overall`, ...percentFormat(2) },
      { key: "cpc", label: AD_WORDS.cpc, values: of((f) => f.cpc), total: average(t.cpc), ...averageMoney(cur) },
      { key: "cpm", label: AD_WORDS.cpm, values: of((f) => f.cpm), total: average(t.cpm), ...averageMoney(cur) },
    ],
  };
}

/**
 * The tab's daily view: every figure per day over the range, then the Days table with its CSV and Excel export
 * (view=days, owner B4; always daily), in the chosen currency (the most spent first; the switch sits in the header
 * row, as it scopes both).
 */
export function AdsDaysSection({ days, base, range, platform }: { days: AdsDaysDto; base: string; range: DateRange; platform: AdBudgetPlatform }) {
  const [wanted, setWanted] = useState<string | null>(null);
  const c = pickCurrency(days, wanted);
  if (!c) return null;
  const q = `${rangeQuery(range.from, range.to)}&platform=${platform}`;
  return (
    <ChartCard label="Ad results per day">
      <TrendPanel
        id={platform === "GOOGLE" ? "google-ads" : "meta-ads"}
        heading="h2"
        main={MAIN}
        {...adsTrend(c)}
        dataFrom={syncedFrom(days.synced)}
        partialKey={partialKey(!!c.weeks)}
        actions={<CurrencySwitch days={days} value={c.currency} onChange={setWanted} name="ads-days-currency" />}
      />
      <section aria-labelledby="ads-days-head" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="ads-days-head" className="text-sm font-medium">Days</h3>
          <div className="flex flex-wrap items-center gap-2">
            <ExportCsvButton url={`${base}/ads/export?format=xlsx&view=days&${q}`} label="Export days to Excel" filename={`${AD_PLATFORMS[platform].slug}-days-${range.from}-${range.to}.xlsx`} />
            <ExportCsvButton url={`${base}/ads/export?format=csv&view=days&${q}`} label="Export days to CSV" filename={`${AD_PLATFORMS[platform].slug}-days-${range.from}-${range.to}.csv`} />
          </div>
        </div>
        <DaysTable c={c} />
      </section>
    </ChartCard>
  );
}

/**
 * The open campaign kept in the URL (`?campaign=`, owner B5), on the Performance page's native history like its tab and
 * range: opening pushes an entry, so browser Back closes the panel; opening another while one is open replaces it, so
 * one Back still closes. Close goes back when this page pushed the entry, else (a shared link) replaces it away. A
 * malformed value is dropped with a replace. Not written to Recent (owner N4); read-only, so no unsaved guard.
 */
export function useCampaignParam() {
  const raw = useSearchParams().get("campaign");
  const open = parseCampaignParam(raw);
  // The URL without `campaign` when this page pushed the panel's entry; null when it didn't (opened from a link).
  const pushedBase = useRef<string | null>(null);
  const write = useCallback((value: string | null, how: "push" | "replace") => {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set("campaign", value);
    else url.searchParams.delete("campaign");
    // null, not window.history.state: Next ignores a call that carries its own state (performance-tabs.tsx).
    if (how === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, []);
  useEffect(() => {
    if (raw !== null && !open) write(null, "replace");
    if (raw === null) pushedBase.current = null;
  }, [raw, open, write]);
  const show = (c: CampaignRef) => {
    if (raw !== null) return write(campaignParam(c), "replace");
    pushedBase.current = withoutCampaign(window.location.href);
    write(campaignParam(c), "push");
  };
  const close = () => {
    const how = closeHow(pushedBase.current, window.location.href);
    pushedBase.current = null;
    if (how === "back") window.history.back();
    else write(null, "replace");
  };
  return { open, show, close };
}

type CampaignItem = PeekBase & { ref: CampaignRef };

/** The panel's totals for one currency: the five the tab shows, plus CTR, CPC and CPM (B3). */
function CampaignTotals({ t }: { t: AdsFigures }) {
  const c = t.currency;
  return (
    // Four columns only when the panel body is wide enough (container query, S12): never values touching. Type a step smaller than Stat's, so amounts in the millions fit; a longer one wraps.
    <div data-draw className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl bg-muted/40 px-4 py-3 [overflow-wrap:anywhere] [&_.text-2xl]:text-xl [&>*]:min-w-0 @xl:grid-cols-4">
      <Stat label={AD_WORDS.spend} value={headlineMoney(t.spend, c)} />
      <Stat label={AD_WORDS.purchases} value={purchases(t.purchases)} />
      <Stat label={AD_WORDS.purchaseValue} value={headlineMoney(t.purchaseValue, c)} />
      <Stat label={AD_WORDS.roas} value={roas(t.roas)} />
      <Stat label={AD_WORDS.costPerPurchase} value={headlineMoney(t.costPerPurchase, c)} />
      <Stat label={AD_WORDS.ctr} value={pct(t.ctr)} />
      <Stat label={AD_WORDS.cpc} value={headlineMoney(t.cpc, c)} />
      <Stat label={AD_WORDS.cpm} value={headlineMoney(t.cpm, c)} />
    </div>
  );
}

/**
 * One campaign's days, loaded when the panel opens (never by the page's poll); a range change reads again and a late
 * answer for another campaign or range is dropped (useLoad). The data goes with the panel once it has slid out.
 */
function CampaignDays({ base, campaign, range, listed }: { base: string; campaign: CampaignRef; range: DateRange; listed: boolean }) {
  const url = `${base}/ads/days?${rangeQuery(range.from, range.to)}&${campaignQuery(campaign)}`;
  const fetcher = useCallback(() => request<AdsDaysDto>(url), [url]);
  const { state, reload } = useLoad(fetcher);
  const [wanted, setWanted] = useState<string | null>(null);
  if (state.kind === "loading") return <ListSkeleton label="Loading the campaign's days" />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see ad results.</p>;
  if (state.kind === "error") return <LoadError message={state.message} onRetry={reload} />;
  const c = pickCurrency(state.data, wanted);
  // A campaign in the list without spend (a live one that didn't spend): no "still connected?" hint (review L10).
  if (!c) {
    return listed
      ? <EmptyState icon={Megaphone} title="No spend in these dates" description="Pick other dates to see its days." />
      : <EmptyState icon={Megaphone} title="No days for this campaign in these dates" description="Pick other dates, or check that its ad account is still connected." />;
  }
  return (
    <div className="flex flex-col gap-4">
      <CurrencySwitch days={state.data} value={c.currency} onChange={setWanted} name="campaign-days-currency" />
      <CampaignTotals t={c.totals} />
      <CampaignChart c={c} dataFrom={syncedFrom(state.data.synced)} />
      <DaysTable c={c} surface="background" />
    </div>
  );
}

/** The campaign panel's chart: spend columns over a ROAS line, two plots on one day axis (owner B1, Q1). */
function CampaignChart({ c, dataFrom }: { c: AdsDaysCurrency; dataFrom: string | null }) {
  const t = adsTrend(c);
  const by = (k: string) => t.figures.find((f) => f.key === k)!;
  const plots: StackPlot[] = [{ series: [{ ...by("spend"), draw: "column" }] }, { series: [{ ...by("roas"), draw: "line" }] }];
  return <DayStack days={t.days} weekly={t.weekly} title={`${by("spend").label} and ROAS per ${t.weekly ? "week" : "day"}`} plots={plots} partialName={roasPartialName(c)} partialKey={partialKey(t.weekly)} dataFrom={dataFrom} />;
}

/**
 * The campaign drill-down (owner answer 26): the Overview's Peek, placed on the page. Mounted beside the tab's body,
 * so the tab's loading, 403 or error states never unmount it. The title is the campaign's cleaned name from the loaded
 * list (else "Campaign"), never the URL's text.
 */
export function CampaignPeek({ base, range, campaigns, open, onClose }: { base: string; range: DateRange; campaigns: AdsCampaignDto[] | null; open: CampaignRef | null; onClose: () => void }) {
  const row = open ? campaigns?.find((c) => c.platform === open.platform && c.accountId === open.accountId && c.campaignId === open.campaignId) : undefined;
  const item: CampaignItem | null = open ? { ref: open, title: row?.campaignName ?? "Campaign", crumb: "Ads › Campaign" } : null;
  const peek = usePeek(item, (i) => campaignParam(i.ref));
  if (!peek.shown) return null;
  const ref = peek.shown.ref;
  return (
    <Peek placement="page" open={peek.live} title={peek.shown.title} crumb={peek.shown.crumb} onClose={onClose} onExited={peek.onExited} asideRef={peek.ref}>
      <PeekSlot to="header">
        <p className="text-xs text-muted-foreground">{AD_PLATFORMS[ref.platform].label}</p>
      </PeekSlot>
      <div className="@container flex flex-col gap-6 px-5 py-4 max-sm:px-3">
        <CampaignTargeting key={`targeting:${campaignParam(ref)}`} base={base} campaign={ref} />
        <CampaignDays key={campaignParam(ref)} base={base} campaign={ref} range={range} listed={!!row && row.campaignId === ref.campaignId} />
      </div>
    </Peek>
  );
}

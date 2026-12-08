"use client";

import { Megaphone } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DayPair } from "@/components/data/day-pair";
import { money, Stat } from "@/components/data/shared";
import { campaignParam, campaignQuery, chartPoints, closeHow, parseCampaignParam, pickCurrency, withoutCampaign, type CampaignRef } from "@/components/performance/ads-days";
import { request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Peek, PeekSlot } from "@/components/workspace/peek";
import { usePeek, type PeekBase } from "@/components/workspace/use-peek";
import { rangeQuery, type DateRange } from "@/lib/data-api";
import { roas } from "@/lib/performance-summary";
import { AD_PLATFORMS, purchasesShown, type AdsCampaignDto, type AdsDaysCurrency, type AdsDaysDto, type AdsFigures } from "@/shared";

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

/** The Days table's columns after the day, in the owner's order: spend, ROAS, then CTR, CPC and CPM, then the rest. */
const DAY_COLUMNS: { label: string; cell: (f: AdsFigures, cur: string) => string }[] = [
  { label: "Spend", cell: (f, c) => money(f.spend, c) },
  { label: "ROAS", cell: (f) => roas(f.roas) },
  { label: "CTR", cell: (f) => pct(f.ctr) },
  { label: "CPC", cell: (f, c) => money(f.cpc, c) },
  { label: "CPM", cell: (f, c) => money(f.cpm, c) },
  { label: "Purchases", cell: (f) => purchases(f.purchases) },
  { label: "Purchase value", cell: (f, c) => money(f.purchaseValue, c) },
  { label: "Cost per purchase", cell: (f, c) => money(f.costPerPurchase, c) },
  { label: "Impressions", cell: (f) => whole(f.impressions) },
  { label: "Clicks", cell: (f) => whole(f.clicks) },
];

/**
 * The Days table (B3): one row per synced day, newest first, in one currency (named in the caption), Meta and Google
 * added (N1); a partial day carries a "Partial" tag naming the platform that hasn't synced it (N3). Numbers right-aligned
 * and tabular. Its own scroll past ~12 rows with the header row sticky; on a narrow screen it scrolls sideways with the
 * day column pinned, so no column is squashed.
 */
export function DaysTable({ c, surface = "card" }: { c: AdsDaysCurrency; /** What the table sits on: the pinned and sticky cells must match it. */ surface?: "card" | "background" }) {
  const rows = c.days.filter((d) => d.figures).reverse();
  const cur = c.currency;
  const years = new Set(rows.map((d) => d.day.slice(0, 4)));
  const bg = surface === "card" ? "bg-card" : "bg-background";
  const pin = `sticky left-0 ${bg} shadow-[1px_0_0_var(--border)]`;
  return (
    <div className="-mx-5 max-sm:-mx-3">
      <p className="px-5 pb-1.5 text-xs text-muted-foreground max-sm:px-3">Amounts in {cur} · newest day first{years.size === 1 ? ` · ${[...years][0]}` : ""}</p>
      <div className="max-h-[28rem] overflow-auto overscroll-x-contain">
        <table className="w-full min-w-[56rem] text-left text-sm">
          <thead className={`sticky top-0 z-20 ${bg} text-xs text-muted-foreground shadow-[0_1px_0_var(--border)]`}>
            <tr>
              <th scope="col" className={`${pin} z-30 px-5 py-2 font-medium max-sm:px-3`}>Day</th>
              {DAY_COLUMNS.map((col) => (
                <th key={col.label} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">{col.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((d) => (
              <tr key={d.day}>
                <th scope="row" className={`${pin} z-10 px-5 py-2 text-left font-medium max-sm:w-36 max-sm:min-w-36 max-sm:px-3`}>
                  <span className="whitespace-nowrap">{dayText(d.day, years.size > 1)}</span>
                  {d.state === "partial" ? (
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs font-normal text-muted-foreground">
                      <span className="rounded-sm border border-border px-1 py-px text-[0.6875rem] font-medium uppercase tracking-wide">Partial</span>
                      {d.missing.map((p) => AD_PLATFORMS[p].label).join(" and ")} not synced
                    </span>
                  ) : null}
                </th>
                {DAY_COLUMNS.map((col) => (
                  <td key={col.label} className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{col.cell(d.figures!, cur)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The tab's daily view: the spend and ROAS pair over the range, then the Days table with its CSV and Excel export
 * (view=days, owner B4), in the chosen currency (the most spent first).
 */
export function AdsDaysSection({ days, base, range }: { days: AdsDaysDto; base: string; range: DateRange }) {
  const [wanted, setWanted] = useState<string | null>(null);
  const c = pickCurrency(days, wanted);
  if (!c) return null;
  const q = rangeQuery(range.from, range.to);
  return (
    <section aria-labelledby="ads-days-head" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ads-days-head" className="text-sm font-medium">Days</h3>
        <div className="flex flex-wrap items-center gap-2">
          <ExportCsvButton url={`${base}/ads/export?format=xlsx&view=days&${q}`} label="Export Excel" filename={`ads-days-${range.from}-${range.to}.xlsx`} />
          <ExportCsvButton url={`${base}/ads/export?format=csv&view=days&${q}`} label="Export CSV" filename={`ads-days-${range.from}-${range.to}.csv`} />
        </div>
      </div>
      {days.currencies.length > 1 ? (
        <div className="self-start"><CurrencySwitch days={days} value={c.currency} onChange={setWanted} name="ads-days-currency" /></div>
      ) : null}
      <DayPair points={chartPoints(c)} currency={c.currency} weekly={!!c.weeks} title={`Spend and ROAS per ${c.weeks ? "week" : "day"}${Object.values(days.synced).filter(Boolean).length > 1 && days.currencies.length === 1 ? ", Meta and Google added" : ""}`} />
      <DaysTable c={c} />
    </section>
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
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/40 px-4 py-3 sm:grid-cols-4">
      <Stat label="Spend" value={money(t.spend, c)} />
      <Stat label="Purchases" value={purchases(t.purchases)} />
      <Stat label="Purchase value" value={money(t.purchaseValue, c)} />
      <Stat label="ROAS" value={roas(t.roas)} />
      <Stat label="Cost per purchase" value={money(t.costPerPurchase, c)} />
      <Stat label="CTR" value={pct(t.ctr)} />
      <Stat label="CPC" value={money(t.cpc, c)} />
      <Stat label="CPM" value={money(t.cpm, c)} />
    </div>
  );
}

/**
 * One campaign's days, loaded when the panel opens (never by the page's poll); a range change reads again and a late
 * answer for another campaign or range is dropped (useLoad). The data goes with the panel once it has slid out.
 */
function CampaignDays({ base, campaign, range }: { base: string; campaign: CampaignRef; range: DateRange }) {
  const url = `${base}/ads/days?${rangeQuery(range.from, range.to)}&${campaignQuery(campaign)}`;
  const fetcher = useCallback(() => request<AdsDaysDto>(url), [url]);
  const { state, reload } = useLoad(fetcher);
  const [wanted, setWanted] = useState<string | null>(null);
  if (state.kind === "loading") return <ListSkeleton label="Loading the campaign's days" />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see ad results.</p>;
  if (state.kind === "error") return <LoadError message={state.message} onRetry={reload} />;
  const c = pickCurrency(state.data, wanted);
  if (!c) return <EmptyState icon={Megaphone} title="No days for this campaign in these dates" description="Pick other dates, or check that its ad account is still connected." />;
  return (
    <div className="flex flex-col gap-4">
      <CurrencySwitch days={state.data} value={c.currency} onChange={setWanted} name="campaign-days-currency" />
      <CampaignTotals t={c.totals} />
      <DayPair points={chartPoints(c)} currency={c.currency} weekly={!!c.weeks} title={`Spend and ROAS per ${c.weeks ? "week" : "day"}`} />
      <DaysTable c={c} surface="background" />
    </div>
  );
}

/**
 * The campaign drill-down (owner answer 26): the Overview's Peek, placed on the page. Mounted beside the tab's body,
 * so the tab's loading, 403 or error states never unmount it. The title is the campaign's cleaned name from the loaded
 * list (else "Campaign"), never the URL's text.
 */
export function CampaignPeek({ base, range, campaigns, open, onClose }: { base: string; range: DateRange; campaigns: AdsCampaignDto[] | null; open: CampaignRef | null; onClose: () => void }) {
  const name = open ? campaigns?.find((c) => c.platform === open.platform && c.accountId === open.accountId && c.campaignId === open.campaignId)?.campaignName : undefined;
  const item: CampaignItem | null = open ? { ref: open, title: name ?? "Campaign", crumb: "Ads › Campaign" } : null;
  const peek = usePeek(item, (i) => campaignParam(i.ref));
  if (!peek.shown) return null;
  const ref = peek.shown.ref;
  return (
    <Peek placement="page" open={peek.live} title={peek.shown.title} crumb={peek.shown.crumb} onClose={onClose} onExited={peek.onExited} asideRef={peek.ref}>
      <PeekSlot to="header">
        <p className="text-xs text-muted-foreground">{AD_PLATFORMS[ref.platform].label}</p>
      </PeekSlot>
      <div className="px-5 py-4 max-sm:px-3">
        <CampaignDays key={campaignParam(ref)} base={base} campaign={ref} range={range} />
      </div>
    </Peek>
  );
}

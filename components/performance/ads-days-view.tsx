"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DayPair } from "@/components/data/day-pair";
import { money, Stat } from "@/components/data/shared";
import { campaignParam, campaignQuery, chartPoints, parseCampaignParam, partialNote, pickCurrency, type CampaignRef } from "@/components/performance/ads-days";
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
const dayText = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

/** The currency switch: only when there are several; client side, no refetch. */
function CurrencySwitch({ days, value, onChange, name }: { days: AdsDaysDto; value: string; onChange: (c: string) => void; name: string }) {
  if (days.currencies.length < 2) return null;
  return <SegmentedRadios size="sm" label="Currency" name={name} value={value} onChange={onChange} options={days.currencies.map((c) => ({ value: c.currency, label: c.currency }))} />;
}

/**
 * The Days table (B3): one row per synced day, newest first, in one currency, Meta and Google added (N1); a partial
 * day says which platform hasn't synced it (N3). Scrolls on its own past ~12 rows, the header staying put.
 */
export function DaysTable({ c }: { c: AdsDaysCurrency }) {
  const rows = c.days.filter((d) => d.figures).reverse();
  const cur = c.currency;
  return (
    <div className="-mx-5 max-h-[28rem] overflow-auto">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 z-10 border-b border-border bg-card text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-5 py-2 font-medium">Day</th>
            {["Spend", "Impressions", "Clicks", "CTR", "CPC", "CPM", "Purchases", "Purchase value", "ROAS", "Cost per purchase"].map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((d) => {
            const f = d.figures!;
            return (
              <tr key={d.day}>
                <th scope="row" className="whitespace-nowrap px-5 py-2 text-left font-medium">
                  {dayText(d.day)}
                  {d.state === "partial" ? <span className="block text-xs font-normal text-muted-foreground">{partialNote(d.missing)}</span> : null}
                </th>
                <td className="px-3 py-2 text-right tabular-nums">{money(f.spend, cur)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{whole(f.impressions)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{whole(f.clicks)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{pct(f.ctr)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(f.cpc, cur)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(f.cpm, cur)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{purchases(f.purchases)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(f.purchaseValue, cur)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{roas(f.roas)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(f.costPerPurchase, cur)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
          <CurrencySwitch days={days} value={c.currency} onChange={setWanted} name="ads-days-currency" />
          <ExportCsvButton url={`${base}/ads/export?format=xlsx&view=days&${q}`} label="Export Excel" filename={`ads-days-${range.from}-${range.to}.xlsx`} />
          <ExportCsvButton url={`${base}/ads/export?format=csv&view=days&${q}`} label="Export CSV" filename={`ads-days-${range.from}-${range.to}.csv`} />
        </div>
      </div>
      <DayPair points={chartPoints(c)} currency={c.currency} weekly={!!c.weeks} title={`Spend and ROAS per ${c.weeks ? "week" : "day"}, Meta and Google added`} />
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
  const pushed = useRef(false);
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
    if (raw === null) pushed.current = false;
  }, [raw, open, write]);
  const show = (c: CampaignRef) => {
    if (raw !== null) return write(campaignParam(c), "replace");
    pushed.current = true;
    write(campaignParam(c), "push");
  };
  const close = () => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else write(null, "replace");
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
  if (!c) return <p className="text-sm text-muted-foreground">No days for this campaign in these dates.</p>;
  return (
    <div className="flex flex-col gap-4">
      <CurrencySwitch days={state.data} value={c.currency} onChange={setWanted} name="campaign-days-currency" />
      <CampaignTotals t={c.totals} />
      <DayPair points={chartPoints(c)} currency={c.currency} weekly={!!c.weeks} title={`Spend and ROAS per ${c.weeks ? "week" : "day"}`} />
      <DaysTable c={c} />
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

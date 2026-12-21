"use client";

import { useCallback } from "react";
import Link from "next/link";
import { rangeLabel } from "@/components/data/date-range";
import { money, Stat } from "@/components/data/shared";
import { request } from "@/components/settings/api";
import { useLoad } from "@/components/settings/shared";
import { LoadFailed } from "@/components/ui/load-failed";
import { Reveal } from "@/components/ui/skeleton";
import { NumbersLoading } from "@/components/workspace/overview-skeletons";
import { SALES_VIEW_SHOWN } from "@/lib/report-views";
import { cn } from "@/lib/utils";
import { defaultRange, rangeQuery, type DateRange } from "@/lib/data-api";
import { ADS_CURRENCY_NOTE, adLinks, adsHref, adSourcesOf, adsThrough, adsView, exVatNotes, isSynced, roas, salesView, type SourceState } from "@/lib/performance-summary";
import type { AdsSummaryDto, DataSourcesDto, SalesSummaryDto } from "@/shared";

const linkClass = "font-medium text-primary-strong underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const tileClass = "-mx-2 block rounded-lg px-2 py-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The Overview's key numbers for the Performance page's default range (28 days to yesterday, or for ads to the last
 * synced day, defaultRange), each a
 * link to its tab on the same days (ads on the Performance report; sales unlinked while the Sales view is hidden): ad spend and ROAS (Meta and Google Ads together, per currency) (flag `ads` + ads.read) and Shopify net sales without VAT
 * and orders (flag `sales` + crm.read). A summary is fetched only for a gate that is open and a source that has synced,
 * never to be hidden. Read once (and on Retry); the fetcher is keyed on the brand and gates only, since Home re-renders
 * every few seconds. Customer follow-ups have no data yet, so they aren't shown.
 */
export function PerformanceSummary({ base, ads, sales }: { base: string; ads: boolean; sales: boolean }) {
  const fetcher = useCallback(async () => {
    const ds = await request<DataSourcesDto>(`${base}/data-sources`);
    const range = defaultRange(ds.timeZone);
    const q = rangeQuery(range.from, range.to);
    const adSources = adSourcesOf(ds.sources);
    // Meta and Google Ads are added up here, so both count the same days: to the last one both have. A disconnected
    // account's sync has stopped for good: it only decides when there is no other.
    const connected = adSources.filter((s) => !s.disconnected);
    const adRange = defaultRange(ds.timeZone, adsThrough(connected) ?? adsThrough(adSources));
    const shop = ds.sources.find((s) => s.kind === "SHOPIFY_ORDERS");
    // Settled one by one: a failed summary shows Retry in its own block, the other keeps its figures.
    const [adsSummary, salesSummary] = await Promise.allSettled([
      ads && adSources.some(isSynced) ? request<AdsSummaryDto>(`${base}/ads/summary?${rangeQuery(adRange.from, adRange.to)}`) : null,
      sales && shop && isSynced(shop) ? request<SalesSummaryDto>(`${base}/sales/summary?${q}`) : null,
    ]);
    return { range, adRange, adSources, shop, adsSummary, salesSummary };
  }, [base, ads, sales]);
  const { state, reload } = useLoad(ads || sales ? fetcher : null);
  if (!ads && !sales) return null;

  let body: React.ReactNode;
  let range: DateRange | null = null;
  if (state.kind === "loading") body = <NumbersLoading n={ads && sales ? 2 : 1} />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">Your role doesn&rsquo;t include these numbers.</p>;
  else if (state.kind === "error") body = <LoadFailed what="the key numbers" onRetry={reload} />;
  else {
    const d = state.data;
    range = d.range;
    body = (
      <div className="flex flex-col gap-5">
        {ads && (
          <Block
            title="Ads"
            note={`${d.adRange.to < d.range.to ? `${rangeLabel(d.adRange)}, the last days synced · ` : ""}${ADS_CURRENCY_NOTE}; ROAS as each platform reports it`}
            links={adLinks(d.adSources).map((l) => ({ label: l.label, href: adsHref(l.tab, d.adRange.from, d.adRange.to) }))}
            state={d.adsSummary.status === "rejected" ? "failed" : adsView(d.adSources, d.adsSummary.value)}
            onRetry={reload}
            none="No ad account connected."
            empty="No ad spend in these days."
            tiles={(f) => [
              { label: "Ad spend", value: money(f.spend, f.currency) },
              { label: "ROAS", value: roas(f.roas) },
            ]}
          />
        )}
        {sales && (
          <Block
            title="Sales"
            note="Shopify orders, test and cancelled left out"
            // While the Sales view is hidden (owner, 2026-12-14) the figures show with no link.
            links={SALES_VIEW_SHOWN ? [{ label: "Sales", href: `/performance?tab=sales&${rangeQuery(d.range.from, d.range.to)}` }] : []}
            state={d.salesSummary.status === "rejected" ? "failed" : salesView(d.shop, d.salesSummary.value)}
            onRetry={reload}
            none="Orders aren't turned on."
            empty="No orders in these days."
            tiles={(f) => [
              {
                label: "Net sales (excl. VAT)",
                value: f.netExVat === null ? "—" : money(f.netExVat, f.currency),
                note: f.netExVat === null ? "Excl. VAT not available for these days yet" : exVatNotes(f).join(" · ") || undefined,
              },
              { label: "Orders", value: f.orders.toLocaleString() },
            ]}
          />
        )}
      </div>
    );
  }

  return (
    <section aria-labelledby="perf-h" className="px-5 pb-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="perf-h" className="text-base font-semibold">
          Performance
        </h2>
        {range && <span className="text-xs text-muted-foreground">Last 28 days · {rangeLabel(range)}</span>}
      </div>
      <div className="mt-4"><Reveal loading={state.kind === "loading"}>{body}</Reveal></div>
    </section>
  );
}

type Tile = { label: string; value: string; note?: string };

/** One source: its figures as links to its tab (or beside the links to its tabs, when two make up the figures), or in words why there are none. */
function Block<T extends { currency: string }>({ title, note, links, state, onRetry, none, empty, tiles }: { title: string; note: string; links: { label: string; href: string }[]; state: SourceState<T> | "failed"; onRetry: () => void; none: string; empty: string; tiles: (f: T) => Tile[] }) {
  const open = links.map((l) => (
    <Link key={l.href} href={l.href} className={cn(linkClass, "mr-3")}>
      Open {l.label}
    </Link>
  ));
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {state === "failed" ? (
        <LoadFailed what={`the ${title} figures`} onRetry={onRetry} />
      ) : state.kind === "none" ? (
        <p className="text-sm text-muted-foreground">
          {none} {open}
        </p>
      ) : state.kind === "waiting" ? (
        <p className="text-sm text-muted-foreground">
          {state.text}. {open}
        </p>
      ) : state.kind === "empty" ? (
        <p className="text-sm text-muted-foreground">
          {empty} {open}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-6 gap-y-3">
          {state.items.flatMap((f) =>
            tiles(f).map((t) => {
              // Several currencies are never added up: each tile names its own.
              const label = state.items.length > 1 ? `${t.label} (${f.currency})` : t.label;
              return (
                <li key={`${f.currency}:${t.label}`}>
                  {links.length === 1 ? (
                    <Link href={links[0].href} className={tileClass} aria-label={`${label}: ${t.value}. Open ${links[0].label}`}>
                      <Stat label={label} value={t.value} />
                    </Link>
                  ) : (
                    <Stat label={label} value={t.value} />
                  )}
                  {t.note && <p className="mt-0.5 text-xs text-muted-foreground">{t.note}</p>}
                </li>
              );
            }),
          )}
        </ul>
      )}
      {state !== "failed" && state.kind === "numbers" && links.length > 1 ? <p className="text-sm">{open}</p> : null}
      {state !== "failed" && state.kind !== "none" && (
        <p className="text-xs text-muted-foreground">
          {[state.kind === "waiting" ? null : state.status, note].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}

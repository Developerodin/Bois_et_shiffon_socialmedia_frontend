"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Table } from "@/components/ui/responsive-table";
import { headlineMoney, money } from "@/components/data/shared";
import { SyncedAt, useReloadWhenSynced } from "@/components/data/synced-at";
import { COUNT, moneyFormat, type TrendDay, type TrendFigure } from "@/components/data/trend-chart";
import { ChartCard, TrendPanel } from "@/components/data/trend-panel";
import { connectionsUrl, errorMessage, request, type Connection } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { addDays, brandApi, change, daysOf, rangeQuery, useReloadOnFocus, zoneToday, type DateRange } from "@/lib/data-api";
import { exVatNotes } from "@/lib/performance-summary";
import { cn } from "@/lib/utils";
import { DATA_SOURCE_SLUGS, type DataSourceDto, type SalesCurrency, type SalesSummaryDto, type SalesTotals, type TurnOnShopifyOrdersBody } from "@/shared";

const aov = (t: SalesTotals) => (t.orders ? Number(t.netSales) / t.orders : 0);
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

/**
 * Shopify orders and revenue per brand-local day, one block per currency (never added across currencies). The first tile
 * is net sales without VAT (from each order's own tax lines); the figures below are as Shopify reports them, VAT
 * included where the shop's prices include it. `source` undefined = orders not turned on.
 */
export function SalesTab({ workspaceId, brandId, range, timeZone, source, canManage, onSourceChanged }: { workspaceId: string; brandId: string; range: DateRange; /** The brand's: the days' zone. */ timeZone: string; source: DataSourceDto | undefined; canManage: boolean; onSourceChanged: () => void }) {
  const base = brandApi(workspaceId, brandId);
  if (!source) {
    return (
      <PageSection id="sales-off" title="Sales" description="Orders and revenue from Shopify, without customer details.">
        {canManage ? <TurnOnOrders workspaceId={workspaceId} brandId={brandId} onDone={onSourceChanged} /> : <p className="text-sm text-muted-foreground">Orders aren&apos;t turned on yet. Ask a workspace owner to turn them on.</p>}
      </PageSection>
    );
  }
  return <SalesNumbers base={base} range={range} timeZone={timeZone} source={source} onSourceChanged={onSourceChanged} />;
}

function SalesNumbers({ base, range, timeZone, source, onSourceChanged }: { base: string; range: DateRange; timeZone: string; source: DataSourceDto; onSourceChanged: () => void }) {
  const { from, to } = range; // the parent makes a new range object each render; refetch on its days only
  const fetcher = useCallback(() => request<SalesSummaryDto>(`${base}/sales/summary?${rangeQuery(from, to)}`).then((d) => ({ ...d, range: { from, to } })), [base, from, to]);
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state);
  useReloadWhenSynced([source], reload);

  let body: React.ReactNode = null;
  let report: React.ReactNode = null;
  if (state.kind === "loading") body = <ListSkeleton label="Loading sales" />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">You can&apos;t see sales.</p>;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else if (!state.data.currencies.length) body = <p className="text-sm text-muted-foreground">No orders in these days. The first sync reads the last 60 days and takes a few minutes.</p>;
  else {
    // Until a new range's numbers land the last ones stay, dimmed and on their own days (as the ads tabs).
    const { currencies, range: read } = state.data;
    const stale = read.from !== from || read.to !== to;
    report = (
      <div aria-busy={stale || undefined} className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-50")}>
        {currencies.map((c) => <CurrencyBlock key={c.currency} c={c} range={read} source={source} timeZone={timeZone} several={currencies.length > 1} />)}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageSection
        id="sales"
        title="Sales"
        className="flex flex-col gap-4"
        description={
          <div className="flex flex-col gap-1">
            <SyncedAt base={base} source={source} syncUrl={`${base}/data-sources/${DATA_SOURCE_SLUGS.SHOPIFY_ORDERS}/sync`} onChanged={onSourceChanged} />
            <p className="text-xs text-muted-foreground">
              {source.label ? `${source.label} · ` : ""}Days in the brand&apos;s time zone. Test and cancelled orders left out. Amounts include VAT where the shop&apos;s prices do, unless they say excl. VAT.
            </p>
            {historyNote(source) ? <p className="text-xs text-muted-foreground">{historyNote(source)}</p> : null}
          </div>
        }
      >
        {body}
      </PageSection>
      {report}
    </div>
  );
}

/** The first orders sync reads this many days back, and the history (once Shopify allows it) this many (server: FIRST_RUN_DAYS, HISTORY_DAYS). */
const FIRST_READ_DAYS = 60;
const HISTORY_DAYS = 730;

/**
 * Whether the stored orders hold all of a day, so a day without any is a real 0. "part": the day of the last full sync
 * itself. Sure of: the 60 days before the last full sync (the first one read them, every later one carries on), and the
 * history as far as it has been read. Once the whole history is in, that is every day between.
 * Ceiling: without the history, days older than those 60 stay a gap though the shop may have had none; the server
 * would have to send the first day it read.
 */
export function salesDayHeld(day: string, source: Pick<DataSourceDto, "lastResult" | "syncedThrough" | "history">, timeZone: string): "full" | "part" | "no" {
  const okAt = source.lastResult?.okAt;
  if (!okAt) return "no";
  const synced = zoneToday(timeZone, new Date(okAt));
  if (day >= synced) return day === synced ? "part" : "no";
  if (day > addDays(synced, -FIRST_READ_DAYS)) return "full";
  const through = source.syncedThrough;
  if (!through || day <= addDays(synced, -HISTORY_DAYS)) return "no";
  return day <= through || (source.history?.allOrders === true && !source.history.loading) ? "full" : "no";
}

/** One currency's days as the trend charts draw them: 0 on a day read in full without orders, else a gap. */
export function salesTrend(c: SalesCurrency, range: DateRange, held: (day: string) => "full" | "part" | "no"): { days: TrendDay[]; figures: TrendFigure[] } {
  const sold = new Map(c.days.map((d) => [d.day, d]));
  const list = daysOf(range);
  const state = new Map(list.map((day) => [day, held(day)]));
  const of = (key: keyof SalesTotals) => list.map((day) => { const d = sold.get(day); return d ? Number(d[key]) : state.get(day) === "full" ? 0 : null; });
  const cash = moneyFormat(c.currency);
  const all = (v: string) => `${headlineMoney(v, c.currency)} in all`;
  return {
    days: list.map((day) => ({ day, partial: state.get(day) === "full" ? null : "may miss orders", missing: "Not read yet" })),
    figures: [
      { key: "orders", label: "Orders", values: of("orders"), total: `${c.totals.orders.toLocaleString()} in all`, ...COUNT },
      { key: "netSales", label: "Net sales", values: of("netSales"), total: all(c.totals.netSales), ...cash },
      { key: "gross", label: "Gross sales", values: of("gross"), total: all(c.totals.gross), ...cash },
      { key: "discounts", label: "Discounts", values: of("discounts"), total: all(c.totals.discounts), ...cash },
      { key: "refunded", label: "Refunded", values: of("refunded"), total: all(c.totals.refunded), ...cash },
    ],
  };
}

/** Pure given its numbers (exported for tests). */
export function CurrencyBlock({ c, range, source, timeZone, several }: { c: SalesCurrency; range: DateRange; source: DataSourceDto; timeZone: string; several: boolean }) {
  const m = (v: string | number) => money(v, c.currency);
  const head = (v: string | number) => headlineMoney(v, c.currency);
  const { totals: now, previous: before } = c;
  const tile = (label: string, key: "netSales" | "gross" | "refunded") => (
    <AnalyticsMetricCard fit label={label} value={Number(now[key])} format={head} before={head(before[key])} delta={key === "refunded" ? null : change(Number(now[key]), Number(before[key]))} />
  );
  const trend = salesTrend(c, range, (day) => salesDayHeld(day, source, timeZone));
  return (
    <section aria-label={`Sales in ${c.currency}`} className="flex flex-col gap-4">
      {several ? <h2 className="px-1 font-display text-lg font-medium">In {c.currency}</h2> : null}
      <AnalyticsMetricGrid count={6} label={`Sales figures in ${c.currency}`}>
        <AnalyticsMetricCard fit label="Net sales (excl. VAT)" value={c.netExVat === null ? null : Number(c.netExVat)} format={head} missing="Not known for these days" hint={exVatNotes(c).join(" · ")} />
        {tile("Net sales", "netSales")}
        {tile("Gross sales", "gross")}
        <AnalyticsMetricCard fit label="Orders" value={now.orders} before={before.orders.toLocaleString()} delta={change(now.orders, before.orders)} />
        <AnalyticsMetricCard fit label="Average order (net)" value={aov(now)} format={head} before={head(aov(before))} delta={change(aov(now), aov(before))} />
        {tile("Refunded", "refunded")}
      </AnalyticsMetricGrid>
      <ChartCard label={`Sales per day in ${c.currency}`}>
        <TrendPanel
          id={`sales-${c.currency}`}
          heading={several ? "h3" : "h2"}
          {...trend}
          partialKey="Lighter: not all of the day's orders may be read"
          note={trend.figures[0].values.includes(null) ? "Days whose orders aren't all read yet are left blank: they are not days without sales." : undefined}
        />
        <details className="text-sm" open>
          <summary className="cursor-pointer py-1 text-xs text-muted-foreground hover:text-foreground print:hidden">By day</summary>
          <div className="mt-2">
            <Table
              head={["Day", "Orders", "Net sales", "Gross sales", "Discounts", "Refunded"]}
              numeric={[1, 2, 3, 4, 5]}
              empty="No orders in this range."
              rows={c.days.map((d) => [dayLabel(d.day), d.orders.toLocaleString(), m(d.netSales), m(d.gross), m(d.discounts), m(d.refunded)])}
            />
          </div>
        </details>
      </ChartCard>
    </section>
  );
}

/** The order history past 60 days: being read, not allowed yet by Shopify, or (done, or unknown) nothing to say. */
export function historyNote(source: DataSourceDto): string | null {
  const h = source.history;
  if (!h) return null;
  if (h.loading) return `Loading older orders${h.through ? `: through ${dayLabel(h.through)}` : ""}`;
  if (h.allOrders === false) {
    return `Orders ${h.visibleSince ? `from ${dayLabel(h.visibleSince.slice(0, 10))} ` : ""}on (Shopify hasn't approved older orders yet)`;
  }
  return null;
}

/** Turn on orders for the brand's Shopify store. The server checks the stored token has read_orders (422 says how to add it). */
function TurnOnOrders({ workspaceId, brandId, onDone }: { workspaceId: string; brandId: string; onDone: () => void }) {
  const fetcher = useCallback(() => request<{ connections: Connection[] }>(connectionsUrl(workspaceId, brandId)), [workspaceId, brandId]);
  const { state, reload } = useLoad(fetcher);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (state.kind === "loading") return <ListSkeleton label="Loading connections" rows={1} />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t turn on orders.</p>;
  if (state.kind === "error") return <LoadError message={state.message} onRetry={reload} />;
  const shops = state.data.connections.filter((c) => c.provider === "SHOPIFY" && c.status === "ACTIVE");
  const shop = shops.find((c) => c.via !== "mcp");
  if (!shop && shops.length) {
    // Shopify MCP reads products only.
    return (
      <p className="text-sm text-muted-foreground">
        Orders need our app (AskCart). {shops[0].displayName} is connected through Shopify MCP, which reads products only.{" "}
        <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Open Connections</Link>
      </p>
    );
  }
  if (!shop) {
    return (
      <p className="text-sm text-muted-foreground">
        Connect Shopify first. <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Open Connections</Link>
      </p>
    );
  }

  const turnOn = async () => {
    setBusy(true);
    setError("");
    try {
      await request<{ source: DataSourceDto }>(`${brandApi(workspaceId, brandId)}/data-sources/${DATA_SOURCE_SLUGS.SHOPIFY_ORDERS}`, { method: "PUT", body: JSON.stringify({ connectionId: shop.id } satisfies TurnOnShopifyOrdersBody) });
      onDone();
    } catch (e) {
      setError(errorMessage(e, "Couldn't turn on orders. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-sm text-muted-foreground">Read order totals from {shop.displayName}: no customer names, emails or addresses. The first sync reads the last 60 days.</p>
      <Button size="sm" disabled={busy} onClick={() => void turnOn()}>{busy ? "Turning on…" : "Turn on orders"}</Button>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Table } from "@/components/ui/responsive-table";
import { spansYears, when } from "@/components/data/day-axis";
import { headlineMoney, money } from "@/components/data/shared";
import { SyncedAt, useReloadWhenSynced } from "@/components/data/synced-at";
import { COUNT, moneyFormat } from "@/components/data/trend-chart";
import { trendPoints } from "@/components/data/trend-days";
import { ByDay, ChartCard, TrendPanel, type Trend } from "@/components/data/trend-panel";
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
  // What the source said it held when these numbers were asked for. The polled one moves on while the history loads, and
  // would turn days these numbers don't have yet into zeros.
  const live = useRef(source);
  useEffect(() => { live.current = source; }, [source]);
  const fetcher = useCallback(() => {
    const asked = live.current;
    return request<SalesSummaryDto>(`${base}/sales/summary?${rangeQuery(from, to)}`).then((d) => ({ ...d, range: { from, to }, asked }));
  }, [base, from, to]);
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
    const { currencies, range: read, asked } = state.data;
    const stale = read.from !== from || read.to !== to;
    report = (
      <div aria-busy={stale || undefined} className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-50")}>
        {currencies.map((c) => <CurrencyBlock key={c.currency} c={c} range={read} source={asked} timeZone={timeZone} several={currencies.length > 1} />)}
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
 * Whether the stored orders hold all of a day, so a day without any is a real 0; in doubt it isn't. "part": some of it.
 * Held in full: the 60 days before the last successful sync (the first one read them, every later one carries on), and
 * the history as far as it has been read; once the whole history is in, every day between.
 * `okAt` is any successful run, a history window's too, and a window reads old orders only: while the history loads, the
 * day before the last one may lack its evening and is "part". Still open, and only a server field can close it (when the
 * last run that read recent orders succeeded): the same day once the last window has run, and the recent days after a
 * daily run that stopped early and a window that then succeeded; both read 0 until the next daily run.
 * Ceiling: without the history, days older than those 60 stay a gap though they may have been read; the server would
 * have to send the first day it read.
 */
export function salesHeld(source: Pick<DataSourceDto, "lastResult" | "syncedThrough" | "history">, timeZone: string): (day: string) => "full" | "part" | "no" {
  const { lastResult, syncedThrough: through, history } = source;
  if (!lastResult?.okAt) return () => "no";
  const synced = zoneToday(timeZone, new Date(lastResult.okAt));
  const [firstRead, oldest] = [addDays(synced, 1 - FIRST_READ_DAYS), addDays(synced, 1 - HISTORY_DAYS)];
  const part = history?.loading ? addDays(synced, -1) : synced;
  const all = history?.allOrders === true && !history.loading;
  return (day) => {
    if (day > synced) return "no";
    if (day >= part) return "part";
    if (day >= firstRead) return "full";
    return through && day >= oldest && (day <= through || all) ? "full" : "no";
  };
}

const SUMS = ["orders", "gross", "discounts", "netSales", "refunded"] as const;
type SalesRow = Record<(typeof SUMS)[number], number>;
const salesRow = (v: (key: (typeof SUMS)[number]) => number) => Object.fromEntries(SUMS.map((k) => [k, v(k)])) as SalesRow;

/** One currency's days (or weeks, when the range is long) as the trend charts draw them: 0 on a day read in full without orders, else a gap. */
export function salesTrend(c: SalesCurrency, range: DateRange, held: (day: string) => "full" | "part" | "no"): Trend & { weekly: boolean } {
  const sold = new Map(c.days.map((d) => [d.day, d]));
  const { weekly, days, rows } = trendPoints<SalesRow>(
    range,
    (day) => {
      const [d, full] = [sold.get(day), held(day) === "full"];
      return { row: d ? salesRow((k) => Number(d[k])) : full ? salesRow(() => 0) : null, partial: full ? null : "may miss orders", missing: "Not read yet" };
    },
    (list) => salesRow((k) => list.reduce((t, r) => t + r[k], 0)),
  );
  const of = (key: keyof SalesRow) => rows.map((r) => r && r[key]);
  const cash = moneyFormat(c.currency);
  const all = (v: string) => `${headlineMoney(v, c.currency)} in all`;
  return {
    weekly,
    days,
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
export function CurrencyBlock({ c, range, source, timeZone, several }: { c: SalesCurrency; range: DateRange; /** As it was when `c` was asked for. */ source: DataSourceDto; timeZone: string; several: boolean }) {
  const m = (v: string | number) => money(v, c.currency);
  const head = (v: string | number) => headlineMoney(v, c.currency);
  const { totals: now, previous: before } = c;
  const tile = (label: string, key: "netSales" | "gross" | "refunded") => (
    <AnalyticsMetricCard fit label={label} value={Number(now[key])} format={head} before={head(before[key])} delta={key === "refunded" ? null : change(Number(now[key]), Number(before[key]))} />
  );
  const held = salesHeld(source, timeZone);
  const trend = salesTrend(c, range, held);
  const sold = new Set(c.days.map((d) => d.day));
  const unread = daysOf(range).some((day) => !sold.has(day) && held(day) !== "full");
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
      <ChartCard label={`Sales per ${trend.weekly ? "week" : "day"} in ${c.currency}`}>
        <TrendPanel
          id={`sales-${c.currency}`}
          heading={several ? "h3" : "h2"}
          {...trend}
          partialKey={trend.weekly ? "Lighter: a week not all in range, or with orders that may not all be read" : "Lighter: not all of the day's orders may be read"}
          note={unread ? `Days without orders that may not all be read yet are left ${trend.weekly ? "out" : "blank"}: they are not days without sales.` : undefined}
        />
        <ByDay>
          {() => (
            <Table
              head={["Day", "Orders", "Net sales", "Gross sales", "Discounts", "Refunded"]}
              numeric={[1, 2, 3, 4, 5]}
              empty="No orders in this range."
              rows={c.days.map((d) => [when(d, false, spansYears(c.days)), d.orders.toLocaleString(), m(d.netSales), m(d.gross), m(d.discounts), m(d.refunded)]).reverse()}
            />
          )}
        </ByDay>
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

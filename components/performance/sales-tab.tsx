"use client";

import { useCallback, useState } from "react";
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
import { brandApi, change, daysOf, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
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
export function SalesTab({ workspaceId, brandId, range, source, canManage, onSourceChanged }: { workspaceId: string; brandId: string; range: DateRange; source: DataSourceDto | undefined; canManage: boolean; onSourceChanged: () => void }) {
  const base = brandApi(workspaceId, brandId);
  if (!source) {
    return (
      <PageSection id="sales-off" title="Sales" description="Orders and revenue from Shopify, without customer details.">
        {canManage ? <TurnOnOrders workspaceId={workspaceId} brandId={brandId} onDone={onSourceChanged} /> : <p className="text-sm text-muted-foreground">Orders aren&apos;t turned on yet. Ask a workspace owner to turn them on.</p>}
      </PageSection>
    );
  }
  return <SalesNumbers base={base} range={range} source={source} canManage={canManage} onSourceChanged={onSourceChanged} />;
}

function SalesNumbers({ base, range, source, canManage, onSourceChanged }: { base: string; range: DateRange; source: DataSourceDto; canManage: boolean; onSourceChanged: () => void }) {
  const { from, to } = range; // the parent makes a new range object each render; refetch on its days only
  // A server from before `unread` can't say: every day is then one that may miss orders, never a false 0, and nothing is compared.
  const fetcher = useCallback(
    () => request<SalesSummaryDto>(`${base}/sales/summary?${rangeQuery(from, to)}`).then((d) => ({ currencies: d.currencies, unread: d.unread ?? daysOf({ from, to }), compare: d.comparable ?? false, range: { from, to } })),
    [base, from, to],
  );
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state);
  useReloadWhenSynced([source], reload);

  let body: React.ReactNode = null;
  let report: React.ReactNode = null;
  if (state.kind === "loading") report = <ListSkeleton label="Loading sales" />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">You can&apos;t see sales.</p>;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else if (!state.data.currencies.length) body = <p className="text-sm text-muted-foreground">{state.data.unread.length ? "No orders read for these days so far, and some may be missing. The first sync reads the last 60 days and takes a few minutes." : "No orders in these days."}</p>;
  else {
    // Until a new range's numbers land the last ones stay, dimmed and on their own days (as the ads tabs).
    const { currencies, range: read, unread, compare } = state.data;
    const stale = read.from !== from || read.to !== to;
    if (!compare) body = <p className="text-xs text-muted-foreground">Some orders from these days or the days before may not have been read, so they aren&apos;t compared.</p>;
    report = (
      <div aria-busy={stale || undefined} className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-50")}>
        {currencies.map((c) => <CurrencyBlock key={c.currency} c={c} range={read} unread={unread} compare={compare} several={currencies.length > 1} />)}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageSection
        quiet
        id="sales"
        title="Sales"
        description={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <SyncedAt base={base} source={source} syncUrl={`${base}/data-sources/${DATA_SOURCE_SLUGS.SHOPIFY_ORDERS}/sync`} canManage={canManage} onChanged={onSourceChanged} />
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

/** Net sales with the discounts added back: refunds are already out, so not Shopify's "gross sales" (lower once orders are refunded). */
const GROSS = "Sales before discounts";
const SUMS = ["orders", "gross", "discounts", "netSales", "refunded"] as const;
type SalesRow = Record<(typeof SUMS)[number], number>;
const salesRow = (v: (key: (typeof SUMS)[number]) => number) => Object.fromEntries(SUMS.map((k) => [k, v(k)])) as SalesRow;

/** One currency's days (or weeks, when the range is long) as the trend charts draw them: 0 on a day read in full without orders, else a gap. `unread`: the days that may miss orders. */
export function salesTrend(c: SalesCurrency, range: DateRange, unread: string[]): Trend & { weekly: boolean } {
  const sold = new Map(c.days.map((d) => [d.day, d]));
  const unsure = new Set(unread);
  const { weekly, days, rows } = trendPoints<SalesRow>(
    range,
    (day) => {
      const [d, full] = [sold.get(day), !unsure.has(day)];
      return { row: d ? salesRow((k) => Number(d[k])) : full ? salesRow(() => 0) : null, partial: full ? null : "may miss orders", missing: "Not read yet" };
    },
    (list) => salesRow((k) => list.reduce((t, r) => t + r[k], 0)),
  );
  const of = (key: keyof SalesRow) => rows.map((r) => r && r[key]);
  const cash = moneyFormat(c.currency);
  // Nothing sold and days unread: no total, as 0 may be false.
  const total = (v: string) => (c.totals.orders || !unread.length ? `${v} in all` : undefined);
  const all = (v: string) => total(headlineMoney(v, c.currency));
  return {
    weekly,
    days,
    figures: [
      { key: "orders", label: "Orders", values: of("orders"), total: total(c.totals.orders.toLocaleString()), ...COUNT },
      { key: "netSales", label: "Net sales", values: of("netSales"), total: all(c.totals.netSales), ...cash },
      { key: "gross", label: GROSS, values: of("gross"), total: all(c.totals.gross), ...cash },
      { key: "discounts", label: "Discounts", values: of("discounts"), total: all(c.totals.discounts), ...cash },
      { key: "refunded", label: "Refunded", values: of("refunded"), total: all(c.totals.refunded), ...cash },
    ],
  };
}

/** Pure given its numbers (exported for tests). */
export function CurrencyBlock({ c, range, unread, compare, several }: { c: SalesCurrency; range: DateRange; /** SalesSummaryDto's. */ unread: string[]; /** Its comparable. */ compare: boolean; several: boolean }) {
  const m = (v: string | number) => money(v, c.currency);
  const head = (v: string | number) => headlineMoney(v, c.currency);
  const { totals: now, previous: before } = c;
  // "was" only when both periods' orders are sure to be read: a part of them would show a rise or fall that isn't one.
  const was = (value: string, delta: string | null) => (compare ? { before: value, delta } : {});
  // No orders, and it isn't sure there were none: no figure rather than a false 0.
  const unsure = !compare && !now.orders && unread.length > 0;
  const sure = (v: number) => (unsure ? null : v);
  const missing = "Not all read yet";
  const tile = (label: string, key: "netSales" | "gross" | "refunded") => (
    <AnalyticsMetricCard fit label={label} missing={missing} value={sure(Number(now[key]))} format={head} hint={key === "gross" ? "After refunds" : undefined} {...was(head(before[key]), key === "refunded" ? null : change(Number(now[key]), Number(before[key])))} />
  );
  const trend = salesTrend(c, range, unread);
  const sold = new Set(c.days.map((d) => d.day));
  const blank = unread.some((day) => !sold.has(day));
  return (
    <section aria-label={`Sales in ${c.currency}`} className="flex flex-col gap-4">
      {several ? <h2 className="px-1 font-display text-lg font-medium">In {c.currency}</h2> : null}
      <AnalyticsMetricGrid count={6} label={`Sales figures in ${c.currency}`}>
        <AnalyticsMetricCard fit label="Net sales (excl. VAT)" value={c.netExVat === null ? null : sure(Number(c.netExVat))} format={head} missing={unsure ? missing : "Not known for these days"} hint={exVatNotes(c).join(" · ")} />
        {tile("Net sales", "netSales")}
        {tile(GROSS, "gross")}
        <AnalyticsMetricCard fit label="Orders" missing={missing} value={sure(now.orders)} {...was(before.orders.toLocaleString(), change(now.orders, before.orders))} />
        <AnalyticsMetricCard fit label="Average order (net)" missing={missing} value={sure(aov(now))} format={head} {...was(head(aov(before)), change(aov(now), aov(before)))} />
        {tile("Refunded", "refunded")}
      </AnalyticsMetricGrid>
      <ChartCard label={`Sales per ${trend.weekly ? "week" : "day"} in ${c.currency}`}>
        <TrendPanel
          id={`sales-${c.currency}`}
          heading={several ? "h3" : "h2"}
          {...trend}
          partialKey={trend.weekly ? "Lighter: a week not all in range, or with orders that may not all be read" : "Lighter: not all of the day's orders may be read"}
          note={blank ? `Days without orders that may not all be read yet are left ${trend.weekly ? "out" : "blank"}: they are not days without sales.` : undefined}
        />
        <ByDay>
          {() => (
            <Table
              head={["Day", "Orders", "Net sales", GROSS, "Discounts", "Refunded"]}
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

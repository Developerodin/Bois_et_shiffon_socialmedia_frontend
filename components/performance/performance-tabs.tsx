"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Entrance } from "@/components/data/entrance";
import { DateRangeFilter, rangeLabel } from "@/components/data/date-range";
import { AdsTab } from "@/components/performance/ads-tab";
import { AiTab } from "@/components/performance/ai-tab";
import { PostsTab } from "@/components/performance/posts-tab";
import { SalesTab } from "@/components/performance/sales-tab";
import { SearchTab } from "@/components/performance/search-tab";
import { WebsiteTab } from "@/components/performance/website-tab";
import { request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { PageHeader } from "@/components/ui/page-header";
import { PillTabs } from "@/components/ui/pill-tabs";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { DateRangeSelector } from "@/components/social/analytics/date-range-selector";
import { ChannelReport, connected, PanelSkeleton } from "@/components/social/analytics/analytics-view";
import { useChannelConnections } from "@/components/social/channel-connection";
import { channelById, type Range } from "@/lib/analytics-channels";
import { brandApi, PRESETS, presetEnd, presetRange, rangeDays, readRange, useReloadOnFocus, withRange, zoneToday, type DateRange } from "@/lib/data-api";
import type { DataSourcesDto } from "@/shared";
import { navFor } from "@/lib/nav";
import { groupsOf, isChannelView, VIEW_LABEL, viewOf, type ReportView } from "@/lib/report-views";

/** How often the sources are read again while a run is queued or running. */
const POLL_MS = 5_000;
/** The same while only history windows (backfill runs, ~50 in a chain lasting up to an hour) are queued or running. */
const BACKFILL_POLL_MS = 60_000;

/**
 * How often to read the sources again: null when nothing is queued or running; every minute when every run in hand
 * is a history window (so a 30–45 min chain costs ~one read a minute, not twelve); 5 s as soon as another run shows.
 */
export function pollEvery(sources: DataSourcesDto["sources"]): number | null {
  const runs = sources.flatMap((s) => (s.sync ? [s.sync] : []));
  if (!runs.length) return null;
  return runs.every((r) => r.backfill) ? BACKFILL_POLL_MS : POLL_MS;
}

/**
 * Two pages share this component (`page`):
 * - "growth", Growth reports (/performance): a Reports | Analytics switch, Reports (the SEO & GEO reports) first;
 *   Analytics groups the views the server page let through (flag + read permission) under Google and Meta
 *   (lib/report-views.ts).
 * - "ads", the Performance report (/ads): Google Ads | Meta Ads tabs, nothing else.
 * The view and the date range live in the URL (?tab, ?from&to; replace, not push) so a reload or a shared link lands
 * on the same view. Prints as the open tab alone (globals.css, data-print-root).
 */
export function PerformanceTabs({ page, workspaceId, brandId, brandName, tabs, initialRange, canManage, canSeeConnections, canSetBudgets = false, canMakeTasks, canWriteArticles, seesSales = false, reports = null }: {
  page: "growth" | "ads";
  workspaceId: string;
  brandId: string;
  brandName: string | null;
  tabs: ReportView[];
  /** ?from&to as they came; checked once the brand's "today" is known. */
  initialRange: { from?: string; to?: string };
  /** integrations.manage: the links to choose in Connections, and turning on orders. */
  canManage: boolean;
  /** May read the brand's connections: the Facebook, Instagram and Threads views say whether the account is connected. */
  canSeeConnections: boolean;
  /** commercial.manage: set ad budgets (the server also needs ads.read, which the Ads tab already does). */
  canSetBudgets?: boolean;
  /** The `tasks` flag and tasks.manage: "Make a task" on a declining page. */
  canMakeTasks: boolean;
  /** The `blog` flag and content.create: "Write an article" after a content brief. */
  canWriteArticles: boolean;
  /** The sales flag and crm.read: the Website view adds purchases and revenue to the visits. */
  seesSales?: boolean;
  /** Growth reports' Reports side (the SEO & GEO reports); the Performance report has none. */
  reports?: ReactNode;
}) {
  // The tab is read from the URL, so a link to another ?tab= (the sidebar's agents) switches it on this page too.
  const urlTab = viewOf(useSearchParams());
  const active = tabs.find((t) => t === urlTab) ?? tabs[0];
  /** A preset's length once one is pressed (each tab ends it on its own presetEnd), or the custom days as chosen. */
  const [picked, setPicked] = useState<number | DateRange | null>(null);
  const isReports = active === "reports";
  // The channel views read their platform directly, over their own period: no stored source, no page date range.
  const isData = !isReports && !isChannelView(active);
  const groups = groupsOf(tabs);
  const group = groups.find((g) => g.views.includes(active));
  /** The view each group was left on, and the last Analytics one, so the switch and the group tabs come back to it. */
  const [last, setLast] = useState<{ analytics?: ReportView; groups: Record<string, ReportView> }>({ groups: {} });
  const [channelDays, setChannelDays] = useState<Range>(28);
  /** The channel whose platform gives no numbers now (refused, or the login is gone): no period to pick there. */
  const [unread, setUnread] = useState<string | null>(null);
  const conns = useChannelConnections(workspaceId, brandId, canSeeConnections && isChannelView(active));

  const base = brandApi(workspaceId, brandId);
  const fetcher = useCallback(() => request<DataSourcesDto>(`${base}/data-sources`), [base]);
  const { state, reload, poll } = useLoad(isData ? fetcher : null);
  useReloadOnFocus(reload, state);

  // One poll for the page while any source has a run queued or running (two ad accounts syncing still read once),
  // skipped while the tab is hidden; the server's answer ends it. A failed poll keeps the numbers on screen (poll).
  const every = isData && state.kind === "ready" ? pollEvery(state.data.sources) : null;
  useEffect(() => {
    if (!every) return;
    const t = window.setInterval(() => {
      if (!document.hidden) poll();
    }, every);
    return () => window.clearInterval(t);
  }, [every, poll]);

  function select(tab: ReportView) {
    if (group) setLast((l) => ({ analytics: active, groups: { ...l.groups, [group.key]: active } }));
    // Native history, not router.push: Next syncs useSearchParams from it without a server round trip.
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    // An open ad campaign (?campaign=) belongs to its ads view: another view closes it.
    url.searchParams.delete("campaign");
    // null, not window.history.state: Next ignores a call that carries its own state, so useSearchParams wouldn't move.
    window.history.replaceState(null, "", url);
  }
  let panel: ReactNode = reports;
  let rangeLine: string | null = null;
  let filter: ReactNode = null;
  if (isChannelView(active)) {
    panel = <div className="@container"><ChannelReport key={active} base={base} conns={conns} id={active} days={channelDays} onUnread={setUnread} /></div>;
    const channel = channelById(active);
    const { state: conn } = connected(conns, channel?.kind === "read" ? channel.provider : null);
    if (unread !== active && (conn === "on" || conn === "unknown")) filter = <DateRangeSelector value={channelDays} onChange={setChannelDays} />;
  }
  if (isData) {
    if (state.kind === "loading") {
      panel =
        active === "posts" ? <ListSkeleton label="Loading" />
        : <PanelSkeleton count={active === "search" || active === "ai" || (active === "website" && !seesSales) ? 4 : active === "website" || active === "sales" ? 6 : 5} line={active === "ai" ? "search" : active === "website" || active === "search" || active === "sales" ? active : "ads"} label="Loading" />;
      // As large as the date range to come (its days on a second line where it is narrow), so nothing moves.
      filter = <div aria-hidden className="h-17 @min-[38rem]:h-[38px] @min-[42rem]:h-17 @min-[51rem]:h-[38px]" />;
    }
    else if (state.kind === "forbidden") panel = <p className="text-sm text-muted-foreground">You can&apos;t see these numbers. Ask a workspace owner for access.</p>;
    else if (state.kind === "error") panel = <LoadError message={state.message} onRetry={reload} />;
    else {
      const { sources, timeZone } = state.data;
      const source = (kind: string) => sources.find((s) => s.kind === kind);
      const search = sources.find((s) => s.kind === "SEARCH_CONSOLE" && s.status !== "OFF"); // a site chosen before stays listed, OFF
      const end = presetEnd(zoneToday(timeZone), active === "search" || active === "ai" ? search?.syncedThrough : null);
      const range = typeof picked === "number" ? presetRange(picked, end) : picked ?? readRange(new URLSearchParams({ from: initialRange.from ?? "", to: initialRange.to ?? "" }), end);
      const changeRange = (r: DateRange) => {
        const days = rangeDays(r);
        setPicked(r.to === end && PRESETS.some((n) => n === days) ? days : r);
        window.history.replaceState(null, "", withRange(window.location.href, r));
      };
      rangeLine = rangeLabel(range);
      filter = <DateRangeFilter range={range} end={end} onChange={changeRange} className="@min-[42rem]:justify-end" />;
      const props = { workspaceId, brandId, canManage, onSourceChanged: reload, range };
      panel =
        active === "search" ? <SearchTab {...props} source={search} canMakeTasks={canMakeTasks} canWriteArticles={canWriteArticles} />
        : active === "ai" ? <AiTab {...props} />
        : active === "sales" ? <SalesTab {...props} source={source("SHOPIFY_ORDERS")} />
        : active === "posts" ? <PostsTab {...props} source={source("POST_METRICS")} />
        : active === "website" ? <WebsiteTab {...props} seesSales={seesSales} />
        // key: the two platforms never show each other's figures while the new ones load.
        : <AdsTab key={active} {...props} platform={active === "google-ads" ? "GOOGLE" : "META"} canSetBudgets={canSetBudgets} sources={sources} />;
    }
  }

  return (
    <div data-print-root className="mx-auto flex max-w-[100rem] flex-col gap-4">
      {page === "ads" ? (
        <PageHeader title={navFor("/ads").title}>Google Ads and Meta Ads: spend, results, budgets and campaigns.</PageHeader>
      ) : (
        <PageHeader title={navFor("/performance").title}>
          How findable the brand is, in search engines and in AI assistants, and how its site is doing.
        </PageHeader>
      )}
      <p className="hidden text-sm print:block">
        {[brandName, VIEW_LABEL[active], rangeLine].filter(Boolean).join(" · ")}
      </p>
      {/* Two rows where there is room; each part drops to a line of its own where there isn't. */}
      <div className="@container flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 print:hidden">
        {page === "ads" ? (
          <PillTabs tabs={tabs.map((t) => ({ key: t, label: VIEW_LABEL[t] }))} current={active} onPick={select} idPrefix="ads" label="Ad platform" />
        ) : (
          <SegmentedRadios
            label="Show"
            name="report-side"
            value={isReports ? "reports" : "analytics"}
            onChange={(side) => select(side === "reports" ? "reports" : last.analytics ?? groups[0].views[0])}
            options={[{ value: "reports", label: "Reports" }, { value: "analytics", label: "Analytics" }]}
          />
        )}
        {filter ? <div className="flex w-full min-w-0 @min-[42rem]:w-auto @min-[42rem]:flex-1 @min-[42rem]:justify-end">{filter}</div> : null}
      </div>
      {group ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <PillTabs tabs={groups.map((g) => ({ key: g.key, label: g.label }))} current={group.key} onPick={(k) => select(last.groups[k] ?? groups.find((g) => g.key === k)!.views[0])} idPrefix="performance" label="Analytics" />
          {group.views.length > 1 ? (
            <div className="flex min-w-0 max-w-full print:hidden">
              <SegmentedRadios key={group.key} label={`${group.label} numbers`} name="report-view" size="sm" scrollable value={active} onChange={select} options={group.views.map((v) => ({ value: v, label: VIEW_LABEL[v] }))} />
            </div>
          ) : null}
        </div>
      ) : null}
      </div>
      <Entrance {...(page === "ads" ? { role: "tabpanel", id: `ads-panel-${active}`, "aria-labelledby": `ads-tab-${active}`, tabIndex: 0 } : group ? { role: "tabpanel", id: `performance-panel-${group.key}`, "aria-labelledby": `performance-tab-${group.key}`, tabIndex: 0 } : {})} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background">
        {panel}
      </Entrance>
    </div>
  );
}

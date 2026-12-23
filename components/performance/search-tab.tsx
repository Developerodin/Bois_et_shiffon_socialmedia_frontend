"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Table } from "@/components/ui/responsive-table";
import { rangeLabel } from "@/components/data/date-range";
import { DAY_YEAR } from "@/components/data/day-axis";
import { ListBars } from "@/components/data/report-bars";
import { RowBar } from "@/components/data/split-table";
import { SyncedAt, useReloadWhenSynced } from "@/components/data/synced-at";
import { COUNT, percentFormat, POSITION } from "@/components/data/trend-chart";
import { trendPoints } from "@/components/data/trend-days";
import { ChartCard, TrendPanel, type Trend } from "@/components/data/trend-panel";
import { errorMessage, request } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { SEARCH_LISTS, SEARCH_WORDS, searchHead, SearchSkeleton } from "@/components/performance/performance-skeletons";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { LoadingArea, Reveal, useReveal } from "@/components/ui/skeleton";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { cn } from "@/lib/utils";
import { addDays, brandApi, change, daysOf, rangeQuery, useFirstDay, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { urlHistoryHref } from "@/lib/seo-links";
import { tasksApi } from "@/lib/tasks-api";
import { WriteBrief } from "@/components/performance/seo-brief";
import {
  DATA_SOURCE_SLUGS, type DataSourceDto, type SearchMetrics, type SearchPageRow, type SearchPagesDto, type SearchQueriesDto, type SearchQueryRow,
  type SearchSummaryDto, type SeoAlertView, type SeoDeclinesDto,
} from "@/shared";

const num = (n: number) => n.toLocaleString();
const pct = (ctr: number | null) => (ctr == null ? "—" : `${(ctr * 100).toFixed(1)}%`);
const pos = (p: number | null) => (p == null ? "—" : p.toFixed(1));
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));
const dayYear = (d: string) => DAY_YEAR.format(new Date(`${d}T00:00:00Z`));

/**
 * Search Console for the brand's site: totals against the previous equal-length period, every day, and the top pages.
 * `source` undefined = no site chosen yet: `canManage` (integrations.manage) gets the link to choose it in Connections.
 */
export function SearchTab({ workspaceId, brandId, range, source, canManage, canMakeTasks, canWriteArticles, onSourceChanged, onFirstDay }: { workspaceId: string; brandId: string; range: DateRange; source: DataSourceDto | undefined; canManage: boolean; canMakeTasks: boolean; canWriteArticles: boolean; onSourceChanged: () => void; /** Hears the first day held. */ onFirstDay?: (day: string) => void }) {
  const base = brandApi(workspaceId, brandId);
  if (!source) {
    return (
      <PageSection id="search-site" title="Search Console" description="Clicks and positions from Google Search, for one site.">
        <ChooseInConnections pick="GOOGLE" canManage={canManage}>No search site chosen yet.</ChooseInConnections>
      </PageSection>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {source.disconnected ? <ChooseInConnections pick="GOOGLE" canManage={canManage}>The Google login behind these numbers was disconnected, so nothing new arrives.</ChooseInConnections> : null}
      <SearchNumbers base={base} range={range} source={source} canManage={canManage} onSourceChanged={onSourceChanged} onFirstDay={onFirstDay} />
      <Declines base={base} source={source} canMakeTasks={canMakeTasks} canWriteArticles={canWriteArticles} />
    </div>
  );
}

const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Pages losing search traffic: the open decline alerts the server found after each daily sync (Google's days, the 28
 * days ending 3 days before the last synced day vs the 28 before). Each page links to its URL history page (the
 * server built the URL); "Make a task" files a task for it, re-checked in 28 days. With tasks on (the tab already
 * needs analytics.read), checked pages go into one AI brief ("Write a brief", up to 20).
 */
function Declines({ base, source, canMakeTasks, canWriteArticles }: { base: string; source: DataSourceDto; canMakeTasks: boolean; canWriteArticles: boolean }) {
  const fetcher = useCallback(() => request<SeoDeclinesDto>(`${base}/search/declines`), [base]);
  const { state, reload } = useLoad(fetcher);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setChecked((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  useReloadOnFocus(reload, state);
  useReloadWhenSynced([source], reload);

  let body: React.ReactNode;
  if (state.kind === "loading") body = <LoadingArea label="Loading pages losing traffic"><ListBars rows={2} /></LoadingArea>;
  else if (state.kind === "forbidden") return null;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else if (!state.data.alerts.length) body = <p className="text-sm text-muted-foreground">No page is losing search traffic right now.</p>;
  else {
    // Only pages still listed count: a reload may have closed some.
    const ids = state.data.alerts.filter((a) => a.url && checked.has(a.id)).map((a) => a.id);
    body = (
      <div className="flex flex-col gap-2">
        {canMakeTasks ? (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <WriteBrief key={ids.join(",")} base={base} body={ids.length ? { from: "declines", alertIds: ids } : null} disabled={ids.length > 20} canWriteArticles={canWriteArticles} />
            <span className="text-xs text-muted-foreground">{ids.length ? `${ids.length} checked` : "Check pages to write one brief for them (up to 20)."}</span>
          </div>
        ) : null}
        <ul className="flex flex-col divide-y divide-border text-sm">
          {state.data.alerts.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                {canMakeTasks && a.url ? (
                  <input type="checkbox" aria-label={`Include ${a.path} in a brief`} className="mt-1 print:hidden" checked={checked.has(a.id)} onChange={() => toggle(a.id)} />
                ) : null}
                <div className="flex min-w-0 flex-col gap-0.5">
                  {a.url ? (
                    <Link href={urlHistoryHref(a.url)} className="break-all font-medium underline-offset-2 hover:underline">{a.path}</Link>
                  ) : (
                    <span className="font-medium">The whole site</span>
                  )}
                  <span>{a.text}</span>
                  <span className="text-xs text-muted-foreground">Since {dayLabel(a.firstDay)}</span>
                </div>
              </div>
              {canMakeTasks ? <DeclineTask base={base} alert={a} /> : null}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <PageSection id="search-declines" title="Pages losing search traffic" description="Clicks down 40% or more, or 3 places lower in Google, over 28 days against the 28 before.">
      <Reveal loading={state.kind === "loading"}>{body}</Reveal>
    </PageSection>
  );
}

/** "Make a task" for one declining page: SEO, the page's URL, re-checked in 28 days. */
function DeclineTask({ base, alert }: { base: string; alert: SeoAlertView }) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One id per row: a retry after a lost answer returns the task the first press made.
  const [requestId] = useState(() => crypto.randomUUID());
  const make = async () => {
    setBusy(true);
    setError("");
    try {
      const task = await tasksApi.create(base, {
        title: (alert.path ? `Win back search traffic: ${alert.path}` : "Win back search traffic across the site").slice(0, 200),
        description: alert.text,
        areas: ["SEO"],
        priority: "NORMAL",
        ...(alert.url ? { url: alert.url } : {}),
        recheckOn: plusDays(28),
        requestId,
      });
      setTaskId(task.id);
    } catch (e) {
      setError(errorMessage(e, "Couldn't make the task. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
      {taskId ? (
        <Button asChild size="sm" variant="outline"><Link href={`/tasks?task=${encodeURIComponent(taskId)}`}>Open task</Link></Button>
      ) : (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void make()}>{busy ? "Making…" : "Make a task"}</Button>
      )}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

function SearchNumbers({ base, range, source, canManage, onSourceChanged, onFirstDay }: { base: string; range: DateRange; source: DataSourceDto; canManage: boolean; onSourceChanged: () => void; onFirstDay?: (day: string) => void }) {
  const { from, to } = range; // the parent makes a new range object each render; refetch on its days only
  const fetcher = useCallback(
    () =>
      Promise.all([
        request<SearchSummaryDto>(`${base}/search/summary?${rangeQuery(from, to)}`),
        request<SearchPagesDto>(`${base}/search/pages?${rangeQuery(from, to)}&sort=clicks`),
        request<SearchQueriesDto>(`${base}/search/queries?${rangeQuery(from, to)}&sort=clicks`),
      ]).then(([summary, pages, queries]) => ({ range: { from, to }, summary, pages, queries })),
    [base, from, to],
  );
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state);
  useReloadWhenSynced([source], reload);
  useFirstDay(state.kind === "ready" ? state.data.summary.dataFrom : null, onFirstDay);

  const reveal = useReveal(state.kind === "loading");

  const header = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <SyncedAt base={base} source={source} syncUrl={`${base}/data-sources/${DATA_SOURCE_SLUGS.SEARCH_CONSOLE}/sync`} canManage={canManage} onChanged={onSourceChanged} />
      <p className="text-xs text-muted-foreground">
        {source.label ? `${source.label} · ` : ""}
        {source.reportsInZone ? "Google's days (Pacific time). " : ""}
        {source.reportedThrough ? `Numbers up to ${dayYear(source.reportedThrough)}. Google takes 2 to 3 days to finish counting a day.` : ""}
      </p>
    </div>
  );

  let body: React.ReactNode = null;
  let report: React.ReactNode = null;
  if (state.kind === "loading") report = <SearchSkeleton />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">You can&apos;t see search numbers.</p>;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else {
    const { summary, pages, queries, range: read } = state.data;
    const none = !summary.days.length && !summary.totals.impressions;
    // Until a new range's numbers land the last ones stay, dimmed and on their own days (as the ads tabs).
    const stale = read.from !== from || read.to !== to;
    // The days start before the stored ones: said beside the totals, instead of the line about the comparison.
    const short = !!summary.dataFrom && read.from < summary.dataFrom;
    body = none ? (
      <p className="text-sm text-muted-foreground">
        {source.reportedThrough && read.from > source.reportedThrough
          ? "Google hasn't finished counting these days yet: it is 2 to 3 days late."
          : summary.historyRead && summary.dataFrom && read.to < summary.dataFrom
          ? `No numbers for these days: Google has nothing before ${dayYear(summary.dataFrom)}.`
          : summary.dataFrom && read.to < summary.dataFrom ? "No numbers for these days: older data isn't here yet."
          : "No numbers for these days yet. The first sync reads the last 90 days in a few minutes; older days, up to 16 months back, follow in the background."}
      </p>
    ) : !short && !summary.previousCovered && summary.dataFrom ? (
      <p className="text-xs text-muted-foreground">Search Console data from {dayYear(summary.dataFrom)}, so there&apos;s no comparison with the days before.</p>
    ) : null;
    const late = unreported(summary.range.to, read.to, source.syncedThrough);
    const trend = none ? null : searchTrend(summary, read, late);
    report = none ? null : (
      <div aria-busy={stale || undefined} className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-50", reveal)}>
        {short ? (
          <Notice>Totals cover {rangeLabel({ from: summary.dataFrom!, to: summary.range.to })} only. {summary.historyRead ? "Google has nothing older." : "Older data isn't here yet."}</Notice>
        ) : null}
        {summary.previousCovered ? <p className="text-xs text-muted-foreground">Compared with {rangeLabel(summary.previousRange)}.</p> : null}
        <Totals now={summary.totals} before={summary.previousCovered ? summary.previous : undefined} />
        <ChartCard label={`Search numbers per ${trend!.weekly ? "week" : "day"}`}>
          <TrendPanel
            id="search"
            heading="h2"
            {...trend!}
            table={trend!.weekly ? searchTrend(summary, read, late, false) : trend!}
            partialKey="Lighter: a week not all in range, or with days missing"
            note={late.size ? `The last ${late.size === 1 ? "day isn't" : `${late.size} days aren't`} reported by Google yet in full, so ${late.size === 1 ? "it is" : "they are"} left out.` : undefined}
          />
        </ChartCard>
        <TopQueries base={base} range={read} first={queries} dataFrom={summary.dataFrom} />
        <TopPages base={base} range={read} first={pages} />
      </div>
    );
  }

  return (
    <>
      <PageSection quiet id="search" title="Search" description={header}>{body}</PageSection>
      {report}
    </>
  );
}

/** The days synced but not finished by Google yet: past the last one the server counts (`reported`), up to the last asked (`to`) or synced. */
export function unreported(reported: string, to: string, synced: string | null | undefined): Set<string> {
  const end = synced && synced < to ? synced : to;
  return new Set(synced && reported < end ? daysOf({ from: addDays(reported, 1), to: end }) : []);
}

/**
 * The range's days (or weeks, when it is long) as the trend charts draw them: a day Google's numbers aren't stored for, or
 * aren't in yet, is a gap, never a 0. A week's click rate and position come from its sums, the position weighted by impressions.
 */
export function searchTrend(s: Pick<SearchSummaryDto, "days" | "totals">, range: DateRange, late: Set<string>, weeks?: boolean): Trend & { weekly: boolean } {
  const held = new Map(s.days.map((d) => [d.day, d]));
  const { weekly, days, rows } = trendPoints<SearchMetrics>(
    range,
    (day) => ({ row: late.has(day) ? null : held.get(day) ?? null, missing: late.has(day) ? "Not reported by Google yet" : held.has(day) ? "No searches showed the site" : "Not synced" }),
    (list) => {
      const add = (v: (d: SearchMetrics) => number) => list.reduce((t, d) => t + v(d), 0);
      const [clicks, impressions] = [add((d) => d.clicks), add((d) => d.impressions)];
      return { clicks, impressions, ctr: impressions ? clicks / impressions : null, position: impressions ? add((d) => (d.position ?? 0) * d.impressions) / impressions : null };
    },
    weeks,
  );
  const of = (v: (d: SearchMetrics) => number | null) => rows.map((d) => d && v(d));
  return {
    weekly,
    days,
    figures: [
      { key: "clicks", label: SEARCH_WORDS.clicks, values: of((d) => d.clicks), total: `${num(s.totals.clicks)} in all`, ...COUNT },
      { key: "impressions", label: SEARCH_WORDS.impressions, values: of((d) => d.impressions), total: `${num(s.totals.impressions)} in all`, ...COUNT },
      { key: "ctr", label: SEARCH_WORDS.ctr, values: of((d) => d.ctr), total: `${pct(s.totals.ctr)} overall`, ...percentFormat() },
      { key: "position", label: SEARCH_WORDS.position, values: of((d) => d.position), total: `${pos(s.totals.position)} overall, 1 is best`, ...POSITION },
    ],
  };
}

/** `before` undefined: the previous period starts before the site's stored history, so no "was" figures (owner). */
export function Totals({ now, before }: { now: SearchMetrics; before: SearchMetrics | undefined }) {
  return (
    <AnalyticsMetricGrid count={4} label="Search figures">
      <AnalyticsMetricCard fit label={SEARCH_WORDS.clicks} value={now.clicks} before={before && num(before.clicks)} delta={before && change(now.clicks, before.clicks)} />
      <AnalyticsMetricCard fit label={SEARCH_WORDS.impressions} value={now.impressions} before={before && num(before.impressions)} delta={before && change(now.impressions, before.impressions)} />
      <AnalyticsMetricCard fit label={SEARCH_WORDS.ctr} value={now.ctr} format={pct} missing="No impressions" before={before && pct(before.ctr)} />
      <AnalyticsMetricCard fit label={SEARCH_WORDS.position} value={now.position} format={pos} missing="No impressions" hint="Lower is better" before={before && pos(before.position)} />
    </AnalyticsMetricGrid>
  );
}

/** The first 50 pages by clicks, then more on asking. */
function TopPages({ base, range, first }: { base: string; range: DateRange; first: SearchPagesDto }) {
  return (
    <MoreRows<SearchPageRow>
      base={base}
      range={range}
      list="pages"
      first={{ rows: first.pages, next: first.nextCursor }}
      rowsOf={(d) => (d as SearchPagesDto).pages}
      title={SEARCH_LISTS.pages.title}
      note="Google reports the top pages each day, so these add up to less than the site total."
      empty="No pages in this range."
      label={(p) => <Link key="p" href={urlHistoryHref(p.page)} className="break-all underline-offset-2 hover:underline">{p.page}</Link>}
    />
  );
}

/** The first 50 search queries by clicks, then more on asking, with how much of the site's clicks they cover. `dataFrom`: where the totals start, said beside them. */
function TopQueries({ base, range, first, dataFrom }: { base: string; range: DateRange; first: SearchQueriesDto; dataFrom: string | null }) {
  const share = first.coverage.clicks;
  // Search terms can start later than the totals: said only then, as the totals' own label covers the rest.
  const since = first.since && first.since > range.from && !(dataFrom && first.since <= dataFrom) ? first.since : null;
  const note = (
    <>
      These are the top 500 searches a day; Google also hides rare searches for privacy.
      {share != null ? ` Together they cover ${Math.round(share * 100)}% of clicks.` : ""}
      {since ? ` They cover the days from ${dayYear(since)} only.` : ""}
    </>
  );
  return (
    <MoreRows<SearchQueryRow>
      base={base}
      range={range}
      list="queries"
      first={{ rows: first.queries, next: first.nextCursor }}
      rowsOf={(d) => (d as SearchQueriesDto).queries}
      title={SEARCH_LISTS.queries.title}
      note={note}
      empty="No queries in this range."
      label={(q) => <span key="q" className="break-words">{q.query}</span>}
    />
  );
}

/** Search rows shown before "Show more". */
const FEW = 5;

/** A table of search rows (pages or queries): the top few, then on asking the rest, 50 at a time from search/<list>. */
export function MoreRows<R extends SearchMetrics>({ base, range, list, first, rowsOf, title, note, empty, label }: {
  base: string;
  range: DateRange;
  list: "pages" | "queries";
  first: { rows: R[]; next: string | null };
  rowsOf: (d: SearchPagesDto | SearchQueriesDto) => R[];
  title: string;
  note: React.ReactNode;
  empty: string;
  label: (r: R) => React.ReactNode;
}) {
  const [more, setMore] = useState<{ for: R[]; rows: R[]; next: string | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A new first page (new range, a reload) drops what was added under the old one.
  const extra = more?.for === first.rows ? more : null;
  const rows = [...first.rows, ...(extra?.rows ?? [])];
  const next = extra ? extra.next : first.next;

  const loadMore = async () => {
    if (!next) return;
    setBusy(true);
    setError("");
    try {
      const d = await request<SearchPagesDto | SearchQueriesDto>(`${base}/search/${list}?${rangeQuery(range.from, range.to)}&sort=clicks&cursor=${encodeURIComponent(next)}`);
      setMore({ for: first.rows, rows: [...(extra?.rows ?? []), ...rowsOf(d)], next: d.nextCursor });
    } catch (e) {
      setError(errorMessage(e, `Couldn't load more ${list}. Try again.`));
    } finally {
      setBusy(false);
    }
  };

  const top = Math.max(...rows.map((r) => r.clicks), 0);

  return (
    <PageSection id={`search-${list}`} title={title} description={note} className="flex flex-col gap-3">
      <div data-draw>
        <Table
          head={searchHead(list)}
          numeric={[1, 2, 3, 4]}
          empty={empty}
          // The name's column takes what room is left, so the bars (clicks) share one scale.
          columnClass={["w-full"]}
          rows={(open ? rows : rows.slice(0, FEW)).map((r) => [<div key="n" className="[overflow-wrap:anywhere]">{label(r)}<RowBar value={r.clicks} top={top} /></div>, num(r.clicks), num(r.impressions), pct(r.ctr), pos(r.position)])}
        />
      </div>
      {rows.length > FEW ? (
        <div className="flex flex-wrap gap-2 print:hidden">
          {open && next ? (
            <Button key="more" size="sm" variant="outline" disabled={busy} onClick={() => void loadMore()}>
              {busy ? "Loading…" : `Show more ${list}`}
            </Button>
          ) : null}
          {/* One button both ways, so keyboard focus stays on it. */}
          <Button key="open" size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Show fewer" : `Show more ${list}`}</Button>
        </div>
      ) : null}
      {open && error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </PageSection>
  );
}

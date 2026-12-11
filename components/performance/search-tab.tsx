"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Table } from "@/components/ui/responsive-table";
import { Stat } from "@/components/data/shared";
import { SyncedAt, useReloadWhenSynced } from "@/components/data/synced-at";
import { connectionsUrl, errorMessage, request, type Connection } from "@/components/settings/api";
import { ListSkeleton, LoadError, selectClass, useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import { cn } from "@/lib/utils";
import { brandApi, change, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { urlHistoryHref } from "@/lib/seo-links";
import { tasksApi } from "@/lib/tasks-api";
import { WriteBrief } from "@/components/performance/seo-brief";
import {
  DATA_SOURCE_SLUGS, type ChooseSearchSiteBody, type DataSourceDto, type SearchMetrics, type SearchPageRow, type SearchPagesDto, type SearchQueriesDto, type SearchQueryRow,
  type SearchSiteDto, type SearchSitesDto, type SearchSummaryDto, type SeoAlertView, type SeoDeclinesDto,
} from "@/shared";

const num = (n: number) => n.toLocaleString();
const pct = (ctr: number | null) => (ctr == null ? "—" : `${(ctr * 100).toFixed(1)}%`);
const pos = (p: number | null) => (p == null ? "—" : p.toFixed(1));
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

/**
 * Search Console for the brand's site: totals against the previous equal-length period, every day, and the top pages.
 * `source` undefined = no site picked yet. `canManage` (integrations.manage) gets the site picker.
 */
export function SearchTab({ workspaceId, brandId, range, source, canManage, canMakeTasks, canWriteArticles, onSourceChanged }: { workspaceId: string; brandId: string; range: DateRange; source: DataSourceDto | undefined; canManage: boolean; canMakeTasks: boolean; canWriteArticles: boolean; onSourceChanged: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const [picking, setPicking] = useState(false);

  if (!source || picking) {
    return (
      <PageSection id="search-site" title="Search Console" description="Clicks and positions from Google Search, for one site.">
        {!canManage ? (
          <p className="text-sm text-muted-foreground">No site picked yet. Ask a workspace owner to pick the brand&apos;s site.</p>
        ) : picking ? (
          <SitePicker workspaceId={workspaceId} brandId={brandId} current={source?.label ?? undefined} onSaved={() => { setPicking(false); onSourceChanged(); }} onCancel={() => setPicking(false)} />
        ) : (
          // The picker asks Google for the sites, so it opens on a press, not on every visit to the tab.
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-muted-foreground">No site picked yet.</p>
            <Button size="sm" onClick={() => setPicking(true)}>Choose site</Button>
          </div>
        )}
      </PageSection>
    );
  }
  return (
    <>
      <SearchNumbers base={base} range={range} source={source} onSourceChanged={onSourceChanged} onChangeSite={canManage ? () => setPicking(true) : undefined} />
      <Declines base={base} source={source} canMakeTasks={canMakeTasks} canWriteArticles={canWriteArticles} />
    </>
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
  if (state.kind === "loading") body = <ListSkeleton label="Loading pages losing traffic" rows={2} />;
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
      {body}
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

function SearchNumbers({ base, range, source, onSourceChanged, onChangeSite }: { base: string; range: DateRange; source: DataSourceDto; onSourceChanged: () => void; onChangeSite?: () => void }) {
  const { from, to } = range; // the parent makes a new range object each render; refetch on its days only
  const fetcher = useCallback(
    () =>
      Promise.all([
        request<SearchSummaryDto>(`${base}/search/summary?${rangeQuery(from, to)}`),
        request<SearchPagesDto>(`${base}/search/pages?${rangeQuery(from, to)}&sort=clicks`),
        request<SearchQueriesDto>(`${base}/search/queries?${rangeQuery(from, to)}&sort=clicks`),
      ]),
    [base, from, to],
  );
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state);
  useReloadWhenSynced([source], reload);

  const header = (
    <div className="flex flex-col gap-1">
      <SyncedAt base={base} source={source} syncUrl={`${base}/data-sources/${DATA_SOURCE_SLUGS.SEARCH_CONSOLE}/sync`} onChanged={onSourceChanged} />
      <p className="text-xs text-muted-foreground">
        {source.label ? `${source.label} · ` : ""}
        {source.reportsInZone ? "Google's days (Pacific time). " : ""}
        The last 2–3 days are still settling at Google.
        {onChangeSite ? (
          <>
            {" "}
            <button type="button" onClick={onChangeSite} className="font-medium underline underline-offset-2 print:hidden">Change site</button>
          </>
        ) : null}
      </p>
    </div>
  );

  let body: React.ReactNode;
  if (state.kind === "loading") body = <ListSkeleton label="Loading search numbers" />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">You can&apos;t see search numbers.</p>;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else {
    const [summary, pages, queries] = state.data;
    body = !summary.days.length && !summary.totals.impressions ? (
      <p className="text-sm text-muted-foreground">No numbers for these days yet. The first sync reads the last 90 days and takes a few minutes.</p>
    ) : (
      <div className="flex flex-col gap-6">
        {!summary.previousCovered && summary.dataFrom ? (
          <p className="text-xs text-muted-foreground">Search Console data from {dayLabel(summary.dataFrom)}, so there&apos;s no comparison with the days before.</p>
        ) : null}
        <Totals now={summary.totals} before={summary.previousCovered ? summary.previous : undefined} />
        <details className="text-sm" open>
          <summary className="cursor-pointer py-1 text-xs text-muted-foreground hover:text-foreground print:hidden">By day</summary>
          <div className="mt-2">
            <Table
              head={["Day", "Clicks", "Impressions", "CTR", "Position"]}
              numeric={[1, 2, 3, 4]}
              empty="No days in this range."
              rows={summary.days.map((d) => [dayLabel(d.day), num(d.clicks), num(d.impressions), pct(d.ctr), pos(d.position)])}
            />
          </div>
        </details>
        <TopQueries base={base} range={range} first={queries} />
        <TopPages base={base} range={range} first={pages} />
      </div>
    );
  }

  return (
    <PageSection id="search" title="Search" description={header} className="flex flex-col gap-4">
      {body}
    </PageSection>
  );
}

/** `before` undefined: the previous period starts before the site's stored history, so no "was" figures (owner). */
export function Totals({ now, before }: { now: SearchMetrics; before: SearchMetrics | undefined }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/40 px-4 py-3 sm:grid-cols-4">
      <Stat label="Clicks" value={num(now.clicks)} before={before && num(before.clicks)} delta={before && change(now.clicks, before.clicks)} />
      <Stat label="Impressions" value={num(now.impressions)} before={before && num(before.impressions)} delta={before && change(now.impressions, before.impressions)} />
      <Stat label="Click-through rate" value={pct(now.ctr)} before={before && pct(before.ctr)} />
      <Stat label="Average position (lower is better)" value={pos(now.position)} before={before && pos(before.position)} />
    </div>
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
      title="Top pages"
      note="Google reports the top pages each day, so these add up to less than the site total."
      empty="No pages in this range."
      label={(p) => <Link key="p" href={urlHistoryHref(p.page)} className="break-all underline-offset-2 hover:underline">{p.page}</Link>}
    />
  );
}

/** The first 50 search queries by clicks, then more on asking, with how much of the site's clicks they cover. */
function TopQueries({ base, range, first }: { base: string; range: DateRange; first: SearchQueriesDto }) {
  const share = first.coverage.clicks;
  const since = first.since && first.since > range.from ? first.since : null;
  const note = (
    <>
      These are the top 500 searches a day; Google also hides rare searches for privacy.
      {share != null ? ` Together they cover ${Math.round(share * 100)}% of clicks.` : ""}
      {since ? ` Queries since ${dayLabel(since)}.` : ""}
    </>
  );
  return (
    <MoreRows<SearchQueryRow>
      base={base}
      range={range}
      list="queries"
      first={{ rows: first.queries, next: first.nextCursor }}
      rowsOf={(d) => (d as SearchQueriesDto).queries}
      title="Top queries"
      note={note}
      empty="No queries in this range."
      label={(q) => <span key="q" className="break-words">{q.query}</span>}
    />
  );
}

/** A table of search rows (pages or queries), 50 at a time from search/<list>, with "Show more". */
function MoreRows<R extends SearchMetrics>({ base, range, list, first, rowsOf, title, note, empty, label }: {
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

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="text-xs text-muted-foreground">{note}</p>
      <Table
        head={[list === "pages" ? "Page" : "Query", "Clicks", "Impressions", "CTR", "Position"]}
        numeric={[1, 2, 3, 4]}
        wide
        empty={empty}
        rows={rows.map((r) => [label(r), num(r.clicks), num(r.impressions), pct(r.ctr), pos(r.position)])}
      />
      {next ? (
        <Button size="sm" variant="outline" className="self-start print:hidden" disabled={busy} onClick={() => void loadMore()}>
          {busy ? "Loading…" : `Show more ${list}`}
        </Button>
      ) : null}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/** Owners pick the site from the Google account's verified sites; saving starts a 90-day backfill on the server. `connectionId`: which Google login; else the first working one. */
export function SitePicker({ workspaceId, brandId, connectionId, current, onSaved, onCancel }: { workspaceId: string; brandId: string; connectionId?: string; current?: string; onSaved: () => void; onCancel: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const fetcher = useCallback(async () => {
    const { connections } = await request<{ connections: Connection[] }>(connectionsUrl(workspaceId, brandId));
    const google = connections.find((c) => c.provider === "GOOGLE" && c.status === "ACTIVE" && (!connectionId || c.id === connectionId));
    if (!google) return { google: null, sites: [] as SearchSiteDto[] };
    const { sites } = await request<SearchSitesDto>(`${base}/google/sites?connectionId=${encodeURIComponent(google.id)}`);
    return { google, sites };
  }, [workspaceId, brandId, connectionId, base]);
  const { state, reload } = useLoad(fetcher);
  const [site, setSite] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (state.kind === "loading") return <ListSkeleton label="Loading your sites" rows={1} />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t pick the site.</p>;
  if (state.kind === "error") return <LoadError message={state.message} onRetry={reload} />;
  const { google, sites } = state.data;
  if (!google) {
    return (
      <p className="text-sm text-muted-foreground">
        Connect Google first. <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Open Connections</Link>
      </p>
    );
  }
  if (!sites.length) return <p className="text-sm text-muted-foreground">This Google account has no verified sites in Search Console.</p>;

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await request<{ source: DataSourceDto }>(`${base}/data-sources/${DATA_SOURCE_SLUGS.SEARCH_CONSOLE}`, { method: "PUT", body: JSON.stringify({ connectionId: google.id, siteUrl: site } satisfies ChooseSearchSiteBody) });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Couldn't save the site. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="search-site-pick" className="text-sm font-medium">Site</label>
      <div className="flex flex-wrap items-center gap-2">
        <select id="search-site-pick" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={site} onChange={(e) => setSite(e.target.value)}>
          <option value="" disabled>Pick a site</option>
          {sites.map((s) => <option key={s.siteUrl} value={s.siteUrl}>{s.siteUrl}</option>)}
        </select>
        <Button size="sm" disabled={busy || !site || site === current} onClick={() => void save()}>{busy ? "Saving…" : "Use this site"}</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
      <p className="text-xs text-muted-foreground">The first sync reads the last 90 days. A new site starts fresh; the old site&apos;s numbers are kept.</p>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

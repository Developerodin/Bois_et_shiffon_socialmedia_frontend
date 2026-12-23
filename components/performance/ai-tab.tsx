"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { rangeLabel } from "@/components/data/date-range";
import { FixProblem } from "@/components/data/fix-problem";
import { SplitTable, type SplitRow } from "@/components/data/split-table";
import { ChartCard, TrendPanel } from "@/components/data/trend-panel";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { AI, AI_COLUMNS, AI_PAGES, AI_WORDS, ReportSkeleton } from "@/components/performance/performance-skeletons";
import { searchTrend } from "@/components/performance/search-tab";
import { request } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { useReveal } from "@/components/ui/skeleton";
import { countryName } from "@/lib/country-name";
import { brandApi, change, rangeQuery, useReloadOnFocus, type DateRange } from "@/lib/data-api";
import { liveCause } from "@/lib/known-problem";
import { cn } from "@/lib/utils";
import { SEARCH_AI_SINCE, type SearchAiDto, type SearchAiRow } from "@/shared";

const num = (n: number) => n.toLocaleString();
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayText = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));
const DEVICE: Record<string, string> = { MOBILE: "Phone", DESKTOP: "Computer", TABLET: "Tablet" };
const PLACE: Record<string, string> = { web: "Google Search (AI Overviews, AI Mode)", webMultimodal: "Multimodal (Lens, Circle to Search)", discover: "Discover" };
/** Why the numbers are saved ones (SearchAiDto.stored). */
const STORED: Record<NonNullable<SearchAiDto["stored"]>["why"], string> = {
  "no-answer": "Google isn't answering",
  login: "Google is disconnected",
  permission: "This Google login can't read the site any more",
  other: "We can't read this from Google just now",
};
/** Countries shown before "Show all". */
const FEW = 6;

/** A page as its path; with its host when the list holds several (a domain property covers them all). */
export function pageNames(urls: readonly string[]): (url: string) => string {
  const read = (u: string) => (URL.canParse(u) ? new URL(u) : null);
  const many = new Set(urls.map((u) => read(u)?.host)).size > 1;
  return (url) => {
    const u = read(url);
    return u ? `${many ? u.host : ""}${u.pathname}${u.search}` : url;
  };
}

/** The brand's site in Google's generative AI results (GET search/ai, read live, kept an hour on the server; our saved days, and a notice, when Google can't be read). */
export function AiTab({ workspaceId, brandId, range, canManage }: { workspaceId: string; brandId: string; range: DateRange; canManage: boolean }) {
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const base = brandApi(workspaceId, brandId);
  const fetcher = useCallback(() => request<SearchAiDto>(`${base}/search/ai?${rangeQuery(from, to)}&saved=1`).then((d) => ({ ...d, asked, to })), [base, from, to, asked]);
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state, { failures: true });
  const reveal = useReveal(state.kind === "loading");

  if (state.kind === "loading") return <ReportSkeleton view="ai" />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see search numbers.</p>;
  if (state.kind === "error" || !state.data.hasSite) {
    return (
      <PageSection {...AI}>
        {state.kind === "error" ? <LoadError message={state.message} onRetry={reload} problem={{ cause: state.cause, canManage, pick: "GOOGLE" }} /> : <ChooseInConnections pick="GOOGLE" canManage={canManage}>No Search Console site chosen yet.</ChooseInConnections>}
      </PageSection>
    );
  }
  const stale = state.data.asked !== asked;
  const { report, stored } = state.data;
  const cause = liveCause(stored);
  return (
    <div aria-busy={stale || undefined} className={cn("@container/site flex flex-col gap-4 transition-opacity", stale && "opacity-50", reveal)}>
      {stored && report ? (
        <Notice tone="warning" title={`${STORED[stored.why] ?? STORED.other}, so these are the numbers we saved for ${rangeLabel(report)}.`}>
          {cause ? <FixProblem live cause={cause} provider="Google" canManage={canManage} pick="GOOGLE" onSync={reload} onGone={() => document.getElementById("content")?.focus()} />
            : stored.why === "login" || stored.why === "permission" ? (canManage ? <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Reconnect in Connections</Link> : "Ask someone who manages connections to reconnect it.")
            : "Open this page again in a few minutes to see the latest numbers."}
        </Notice>
      ) : null}
      <AiReport r={report} to={stored && report ? report.to : state.data.to} />
    </div>
  );
}

/** The report itself: pure given its numbers (exported for tests). Null: the days are before Google counted AI results. `to`: the last day asked for. */
export function AiReport({ r, to }: { r: SearchAiDto["report"]; to: string }) {
  const [all, setAll] = useState(false);
  const shown = !!r && (r.totals.impressions > 0 || r.places.length > 0);
  if (!r || !shown) {
    return (
      <PageSection {...AI}>
        <p className="text-sm text-muted-foreground">
          {r && !r.days.length ? "Google hasn't finished counting these days yet: it is 2 to 3 days late." : r ? "Google has no AI results for this site in these days. It leaves them out while a site is rarely shown in them." : `Google counts AI results from ${dayText(SEARCH_AI_SINCE)}. Pick later days.`}
        </p>
      </PageSection>
    );
  }
  const { totals: t, previous } = r;
  // Nothing at all before: no comparison rather than a rise from zero (as the other tabs).
  const p = previous?.impressions ? previous : null;
  const days = r.days.map((d) => ({ ...d, position: null }));
  const trendOf = (weeks?: boolean) => {
    const x = searchTrend({ days, totals: { ...t, position: null } }, r, new Set(), weeks);
    return { ...x, figures: x.figures.filter((f) => f.key !== "position") }; // Google gives none for AI results
  };
  const trend = trendOf();
  const rows = (list: SearchAiRow[], name: (n: string) => string): SplitRow[] =>
    list.map((x) => ({ key: x.name, name: name(x.name), value: x.impressions, cells: [num(x.impressions), num(x.clicks), pct(x.ctr)] }));
  const columns = AI_COLUMNS;
  const starts = r.from === SEARCH_AI_SINCE ? `Counted from ${dayText(r.from)}, Google's first day of AI numbers. ` : "";

  return (
    <>
      <PageSection quiet {...AI}>{p ? <p className="text-xs text-muted-foreground">Compared with {rangeLabel(r.previousRange)}.</p> : null}</PageSection>
      <AnalyticsMetricGrid count={4} label="AI result figures">
        <AnalyticsMetricCard fit label={AI_WORDS.clicks} value={t.clicks} before={p ? num(p.clicks) : undefined} delta={p ? change(t.clicks, p.clicks) : undefined} />
        <AnalyticsMetricCard fit label={AI_WORDS.impressions} value={t.impressions} before={p ? num(p.impressions) : undefined} delta={p ? change(t.impressions, p.impressions) : undefined} />
        <AnalyticsMetricCard fit label={AI_WORDS.ctr} value={t.ctr} format={pct} missing="Not shown" before={p ? pct(p.ctr) : undefined} />
        <AnalyticsMetricCard fit label={AI_WORDS.share} value={r.allClicks ? t.clicks / r.allClicks : null} format={pct} missing="No search clicks" hint={`${num(r.allClicks)} search clicks in all`} />
      </AnalyticsMetricGrid>

      <ChartCard label={`AI results per ${trend.weekly ? "week" : "day"}`}>
        <TrendPanel
          id="ai" heading="h2" table={trendOf(false)} {...trend}
          partialKey="Lighter: a week not all in range, or with days missing"
          note={`${starts}${r.to < to ? `Google hasn't reported the days after ${dayText(r.to)} yet in full, so they are left out. ` : ""}AI clicks are part of the Search tab's clicks, so don't add them up.`}
        />
      </ChartCard>

      <PageSection {...AI_PAGES}>
        <SplitTable hideTitle title={AI_PAGES.title} nameHead="Page" columns={columns} rows={rows(r.pages, pageNames(r.pages.map((x) => x.name)))} />
      </PageSection>

      {/* Short, Countries ends level with the two cards beside it; opened, it takes the row and they go under it side by side, so no corner stays empty. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @min-[62rem]/site:grid-cols-2">
        <div className={cn("grid grid-cols-[minmax(0,1fr)]", all && "@min-[62rem]/site:col-span-full")}>
        <PageSection id="ai-countries" title="Countries" className="flex flex-col items-start gap-3 [&>[data-draw]]:w-full">
          <SplitTable hideTitle title="Countries" nameHead="Country" columns={columns} rows={rows(all ? r.countries : r.countries.slice(0, FEW), (c) => (c === "ZZZ" ? "Unknown" : countryName(c)))} />
          {r.countries.length > FEW ? (
            <Button size="sm" variant="outline" aria-expanded={all} onClick={() => setAll((a) => !a)} className="print:hidden">{all ? "Show fewer" : `Show all ${r.countries.length}`}</Button>
          ) : null}
        </PageSection>
        </div>
        <div className={cn("flex min-w-0 flex-col gap-4", all && "@min-[62rem]/site:col-span-full @min-[62rem]/site:grid @min-[62rem]/site:grid-cols-2")}>
          <PageSection id="ai-devices" title="Devices">
            <SplitTable hideTitle title="Devices" nameHead="Device" columns={columns} rows={rows(r.devices, (d) => DEVICE[d] ?? d)} />
          </PageSection>
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)]">
          <PageSection id="ai-places" title="Where the AI results were">
            <SplitTable hideTitle title="Where the AI results were" nameHead="Place" columns={columns} rows={rows(r.places, (x) => PLACE[x] ?? x)} />
          </PageSection>
          </div>
        </div>
      </div>
    </>
  );
}

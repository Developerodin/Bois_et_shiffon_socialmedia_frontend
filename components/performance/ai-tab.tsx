"use client";

import { useCallback, useState } from "react";
import { SplitTable, type SplitRow } from "@/components/data/split-table";
import { ChartCard, TrendPanel } from "@/components/data/trend-panel";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { searchTrend, unreported } from "@/components/performance/search-tab";
import { request } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { PanelSkeleton } from "@/components/social/analytics/analytics-view";
import { Button } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import { countryName } from "@/lib/country-name";
import { addDays, brandApi, change, rangeQuery, useReloadOnFocus, zoneToday, type DateRange } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import { SEARCH_AI_SINCE, SEARCH_CONSOLE_ZONE, type SearchAiDto, type SearchAiRow } from "@/shared";

const num = (n: number) => n.toLocaleString();
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayText = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));
const DEVICE: Record<string, string> = { MOBILE: "Phone", DESKTOP: "Computer", TABLET: "Tablet" };
const PLACE: Record<string, string> = { web: "Google Search (AI Overviews, AI Mode)", webMultimodal: "Multimodal (Lens, Circle to Search)", discover: "Discover" };
/** Countries shown before "Show all". */
const FEW = 6;
const ABOUT = "How the site does in Google's AI Overviews and AI Mode, from Search Console. ChatGPT and the Gemini app aren't in these numbers.";

/** A page as its path; with its host when the list holds several (a domain property covers them all). */
export function pageNames(urls: readonly string[]): (url: string) => string {
  const read = (u: string) => (URL.canParse(u) ? new URL(u) : null);
  const many = new Set(urls.map((u) => read(u)?.host)).size > 1;
  return (url) => {
    const u = read(url);
    return u ? `${many ? u.host : ""}${u.pathname}${u.search}` : url;
  };
}

/** The brand's site in Google's generative AI results (GET search/ai, read live, kept an hour on the server). */
export function AiTab({ workspaceId, brandId, range, canManage }: { workspaceId: string; brandId: string; range: DateRange; canManage: boolean }) {
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const base = brandApi(workspaceId, brandId);
  const fetcher = useCallback(() => request<SearchAiDto>(`${base}/search/ai?${rangeQuery(from, to)}`).then((d) => ({ ...d, asked })), [base, from, to, asked]);
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state, { failures: true });

  if (state.kind === "loading") return <PanelSkeleton count={4} line="search" label="Loading AI results" />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see search numbers.</p>;
  if (state.kind === "error" || !state.data.hasSite) {
    return (
      <PageSection id="ai" title="Generative AI in Google" description={ABOUT}>
        {state.kind === "error" ? <LoadError message={state.message} onRetry={reload} problem={{ cause: state.cause, canManage, pick: "GOOGLE" }} /> : <ChooseInConnections pick="GOOGLE" canManage={canManage}>No Search Console site chosen yet.</ChooseInConnections>}
      </PageSection>
    );
  }
  const stale = state.data.asked !== asked;
  return (
    <div aria-busy={stale || undefined} className={cn("@container/site flex flex-col gap-4 transition-opacity", stale && "opacity-50")}>
      <AiReport r={state.data.report} />
    </div>
  );
}

/** The report itself: pure given its numbers (exported for tests). Null: the days are before Google counted AI results. */
export function AiReport({ r }: { r: SearchAiDto["report"] }) {
  const [all, setAll] = useState(false);
  const shown = !!r && (r.totals.impressions > 0 || r.places.length > 0);
  if (!r || !shown) {
    return (
      <PageSection id="ai" title="Generative AI in Google" description={ABOUT}>
        <p className="text-sm text-muted-foreground">
          {r ? "Google has no AI results for this site in these days. It leaves them out while a site is rarely shown in them." : `Google counts AI results from ${dayText(SEARCH_AI_SINCE)}. Pick later days.`}
        </p>
      </PageSection>
    );
  }
  const { totals: t, previous } = r;
  // Nothing at all before: no comparison rather than a rise from zero (as the other tabs).
  const p = previous?.impressions ? previous : null;
  const days = r.days.map((d) => ({ ...d, position: null }));
  const readTo = addDays(zoneToday(SEARCH_CONSOLE_ZONE), -1); // read live, so up to Google's yesterday
  const late = unreported(days, readTo);
  const trendOf = (weeks?: boolean) => {
    const x = searchTrend({ days, totals: { ...t, position: null } }, r, readTo, weeks);
    return { ...x, figures: x.figures.filter((f) => f.key !== "position") }; // Google gives none for AI results
  };
  const trend = trendOf();
  const rows = (list: SearchAiRow[], name: (n: string) => string): SplitRow[] =>
    list.map((x) => ({ key: x.name, name: name(x.name), value: x.impressions, cells: [num(x.impressions), num(x.clicks), pct(x.ctr)] }));
  const columns = ["Impressions", "Clicks", "CTR"];
  const starts = r.from === SEARCH_AI_SINCE ? `Counted from ${dayText(r.from)}, Google's first day of AI numbers. ` : "";

  return (
    <>
      <PageSection quiet id="ai" title="Generative AI in Google" description={ABOUT} />
      <AnalyticsMetricGrid count={4} label="AI result figures">
        <AnalyticsMetricCard fit label="Clicks from AI results" value={t.clicks} before={p ? num(p.clicks) : undefined} delta={p ? change(t.clicks, p.clicks) : undefined} />
        <AnalyticsMetricCard fit label="Times shown in AI results" value={t.impressions} before={p ? num(p.impressions) : undefined} delta={p ? change(t.impressions, p.impressions) : undefined} />
        <AnalyticsMetricCard fit label="Click-through rate" value={t.ctr} format={pct} missing="Not shown" before={p ? pct(p.ctr) : undefined} />
        <AnalyticsMetricCard fit label="Share of all Google Search clicks" value={r.allClicks ? t.clicks / r.allClicks : null} format={pct} missing="No search clicks" hint={`${num(r.allClicks)} search clicks in all`} />
      </AnalyticsMetricGrid>

      <ChartCard label={`AI results per ${trend.weekly ? "week" : "day"}`}>
        <TrendPanel
          id="ai" heading="h2" table={trendOf(false)} {...trend}
          partialKey="Lighter: a week not all in range, or with days missing"
          note={`${starts}${late.size ? `The last ${late.size === 1 ? "day isn't" : `${late.size} days aren't`} reported by Google yet. ` : ""}AI clicks are part of the Search tab's clicks, so don't add them up.`}
        />
      </ChartCard>

      <PageSection id="ai-pages" title="Pages shown in AI results" description="Most shown first, up to 25. Google doesn't say which searches led to them.">
        <SplitTable hideTitle title="Pages shown in AI results" nameHead="Page" columns={columns} rows={rows(r.pages, pageNames(r.pages.map((x) => x.name)))} />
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

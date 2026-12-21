"use client";

import { useCallback, type ReactNode } from "react";
import Link from "next/link";
import { headlineMoney, money } from "@/components/data/shared";
import { shareColours, ShareDonut } from "@/components/data/share-donut";
import { SplitTable, type SplitRow } from "@/components/data/split-table";
import { StepFunnel } from "@/components/data/step-funnel";
import { COUNT, moneyFormat } from "@/components/data/trend-chart";
import { trendPoints } from "@/components/data/trend-days";
import { ChartCard, TrendPanel, type Trend } from "@/components/data/trend-panel";
import { request } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { ChooseInConnections } from "@/components/performance/choose-in-connections";
import { ReportSkeleton, SITE_CHANNELS, SITE_SALES, SITE_WORDS } from "@/components/performance/performance-skeletons";
import { SearchSources } from "@/components/performance/search-sources";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { useReveal } from "@/components/ui/skeleton";
import { brandApi, change, rangeQuery, useFirstDay, useReloadOnFocus, zoneToday, type DateRange } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import type { SiteAnalytics, SiteAnalyticsDto, SiteRow, SiteStep } from "@/shared";

const num = (n: number | null) => (n === null ? "—" : n.toLocaleString());
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const STEP: Record<SiteStep, string> = { view_item: "Looked at a product", add_to_cart: "Added to cart", begin_checkout: "Started checkout", purchase: "Bought" };
const DEVICE: Record<string, string> = { mobile: "Phone", desktop: "Computer", tablet: "Tablet", "smart tv": "TV" };
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayYear = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));
const span = (r: DateRange) => DAY.formatRange(new Date(`${r.from}T00:00:00Z`), new Date(`${r.to}T00:00:00Z`));

/**
 * The website's numbers from the brand's chosen Google Analytics property (GET google/analytics, read live, kept 15
 * minutes on the server). Nothing is read until someone who manages connections has chosen a property: a Google login
 * often sees other companies' too, so none is suggested as chosen.
 */
export function WebsiteTab({ workspaceId, brandId, range, canManage, seesSales = true, onFirstDay }: { workspaceId: string; brandId: string; range: DateRange; canManage: boolean; /** Two figures more to come. */ seesSales?: boolean; /** Hears the first day the property has. */ onFirstDay?: (day: string) => void }) {
  const base = brandApi(workspaceId, brandId);
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const fetcher = useCallback(() => request<SiteAnalyticsDto>(`${base}/google/analytics?${rangeQuery(from, to)}`).then((d) => ({ ...d, asked, to })), [base, from, to, asked]);
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state, { failures: true });
  useFirstDay(state.kind === "ready" ? state.data.report?.firstDay : null, onFirstDay);
  const reveal = useReveal(state.kind === "loading");

  if (state.kind === "loading") return <ReportSkeleton view="website" sales={seesSales} />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see website numbers.</p>;
  if (state.kind === "error") {
    return (
      <PageSection id="website" title="Analytics" className="flex flex-col gap-4">
        <LoadError message={state.message} onRetry={reload} problem={{ cause: state.cause, canManage, pick: "GOOGLE" }} />
        {/* Also the way on when the login was disconnected or lost the website; a known cause has its own window. */}
        {canManage && !state.cause ? <p className="text-sm text-muted-foreground">The website is chosen in <Link href="/connections?pick=GOOGLE" className="font-medium text-foreground underline underline-offset-2">Connections</Link>.</p> : null}
      </PageSection>
    );
  }
  const { property, report } = state.data;
  if (!property || !report) {
    return (
      <PageSection id="website" title="Analytics" description="Visits, where they came from, and what they bought, from Google Analytics.">
        <ChooseInConnections pick="GOOGLE" canManage={canManage}>No website chosen yet.</ChooseInConnections>
      </PageSection>
    );
  }
  // A new range keeps the last figures, dimmed, until its own arrive (as the ads tabs).
  const stale = state.data.asked !== asked;
  return (
    <div aria-busy={stale || undefined} className={cn("@container/site flex flex-col gap-4 transition-opacity", stale && "opacity-50", reveal)}>
      <WebsiteReport name={property.name} r={report} to={state.data.to} search={<SearchSources workspaceId={workspaceId} brandId={brandId} range={range} canManage={canManage} seesSales={seesSales} />} />
    </div>
  );
}

const PAIR = "grid grid-cols-[minmax(0,1fr)] gap-4";
const TWO = "@min-[62rem]/site:grid-cols-2";

/** A split's donut beside its table, or the table alone when there is no split to draw. */
function Shares({ title, nameHead, columns, rows, total }: { title: string; nameHead: string; columns: string[]; rows: SplitRow[]; total: number }) {
  return (
    <div className="@container">
      <div className="flex flex-col gap-6 @min-[44rem]:flex-row @min-[44rem]:items-center @min-[44rem]:gap-8 [&>figure]:@min-[44rem]:w-72 [&>figure]:@min-[44rem]:shrink-0">
        <ShareDonut title={`${title}: share of visits`} what="visits" rows={rows} total={total} />
        <div className="min-w-0 flex-1">
          <SplitTable hideTitle title={title} nameHead={nameHead} columns={columns} rows={rows} colours={shareColours(rows)} />
        </div>
      </div>
    </div>
  );
}

/**
 * The months of the report with many visits that did nothing on the site, as automated traffic (bots) leaves: at least
 * BOT_VISITS visits, under BOT_ENGAGED of them engaged, and BOT_JUMP times the visits a day of the middle one of
 * the report's other months (the middle, so two such months don't hide each other). All three, so a sale (busy, but engaged as usual), a small site and one that is always little engaged aren't
 * flagged. The figures stay Google's. Ceilings: a burst of a few days inside a busy month can stay under them, and a
 * report within one month has no other to compare with, so only the first two count; one of two such months alone flags
 * neither.
 */
const BOT_VISITS = 1_000;
const BOT_ENGAGED = 0.2;
const BOT_JUMP = 2;
export function idleMonths(days: SiteAnalytics["days"]): string[] {
  const by = new Map<string, { days: number; visits: number; engaged: number }>();
  for (const d of days) {
    const m = by.get(d.day.slice(0, 7)) ?? { days: 0, visits: 0, engaged: 0 };
    // An answer without engaged visits gives NaN, which flags nothing.
    by.set(d.day.slice(0, 7), { days: m.days + 1, visits: m.visits + d.sessions, engaged: m.engaged + (d.engaged ?? NaN) });
  }
  return [...by].filter(([month, m]) => {
    const others = [...by].filter(([other, o]) => other !== month && o.visits).map(([, o]) => o.visits / o.days).sort((a, b) => a - b);
    const usual = others.length ? others[Math.floor((others.length - 1) / 2)] : NaN; // NaN: no other month
    return m.visits >= BOT_VISITS && m.engaged / m.visits < BOT_ENGAGED && !(m.visits / m.days < BOT_JUMP * usual);
  }).map(([month]) => month);
}
const MONTH = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const LIST = new Intl.ListFormat(undefined);

/** The report's days (or weeks, when the range is long) as the trend charts draw them. The server fills a day without visits with a real 0; one before the property's first is a gap, and today isn't over. */
export function siteTrend(r: SiteAnalytics, weeks?: boolean): Trend & { weekly: boolean } {
  const today = zoneToday(r.timeZone, new Date(r.readAt));
  const held = new Map(r.days.map((d) => [d.day, d]));
  type Row = Pick<SiteAnalytics["days"][number], "sessions" | "purchases" | "revenue">;
  const { weekly, days, rows } = trendPoints<Row>(
    r.range,
    (day) => (r.firstDay && day < r.firstDay
      ? { row: null, missing: "Before Google Analytics had data" }
      : { row: day > today ? null : held.get(day) ?? null, partial: day === today ? "day not over yet" : null, missing: day > today ? "Not yet" : undefined }),
    (list) => list.reduce((t, d) => ({ sessions: t.sessions + d.sessions, purchases: (t.purchases ?? 0) + (d.purchases ?? 0), revenue: (t.revenue ?? 0) + (d.revenue ?? 0) })),
    weeks,
  );
  const of = (v: (d: Row) => number | null) => rows.map((d) => d && v(d));
  const all = r.totals;
  return {
    weekly,
    days,
    figures: [
      { key: "visits", label: "Visits", values: of((d) => d.sessions), total: `${num(all.sessions)} in all`, ...COUNT },
      ...(all.revenue === null ? [] : [
        { key: "purchases", label: "Purchases", values: of((d) => d.purchases), total: `${num(all.purchases)} in all`, ...COUNT },
        { key: "revenue", label: "Revenue", values: of((d) => d.revenue), total: `${headlineMoney(all.revenue, r.currency)} in all`, ...moneyFormat(r.currency) },
      ]),
    ],
  };
}

/** The report itself: pure given its numbers (exported for tests). Sales figures are null for people who can't see sales. */
export function WebsiteReport({ name, r, to = r.range.to, search }: { /** Only for people who manage connections. */ name: string | null; r: SiteAnalytics; /** The last day asked for: the report ends earlier when that day isn't over in the property's zone. */ to?: string; /** Search Console's cards, under where the visits came from. */ search?: ReactNode }) {
  const { totals: t, currency } = r;
  const { firstDay } = r;
  if (firstDay && r.range.to < firstDay) {
    return (
      <>
        <PageSection id="website" title="Analytics">
          <p className="text-sm text-muted-foreground">No numbers for these days: Google Analytics has nothing before {dayYear(firstDay)}.</p>
        </PageSection>
        {search}
      </>
    );
  }
  // Compared only with a period the property counted in full, and never while the last day is still running.
  const short = !!firstDay && r.range.from < firstDay;
  const early = !!firstDay && r.previousRange.from < firstDay;
  const running = r.range.to >= zoneToday(r.timeZone, new Date(r.readAt));
  const p = firstDay && !early && !running && r.previous.sessions ? r.previous : null;
  const compared = p ? `compared with ${span(r.previousRange)}`
    : short ? null // the notice under it says which days there are
    : early ? `data starts ${dayYear(firstDay!)}, so there's no comparison with ${span(r.previousRange)}`
    : running ? `${dayYear(r.range.to)} isn't over yet, so there's no comparison`
    : r.previous.sessions ? "we couldn't check when the data starts, so there's no comparison"
    : `no visits were counted in ${span(r.previousRange)}, so there's no comparison`;
  // The period before, by idleMonths' limits: its burst makes this one look like a fall.
  const idleBefore = !!p && p.sessions >= BOT_VISITS && p.engagementRate !== null && p.engagementRate < BOT_ENGAGED && p.sessions >= BOT_JUMP * t.sessions;
  const idle = idleMonths(r.days.filter((d) => !firstDay || d.day >= firstDay));
  const sales = t.revenue !== null;
  const columns = ["Visits", ...(sales ? ["Purchases", "Revenue"] : [])];
  const rows = (list: SiteRow[], label: (n: string) => string = (n) => n): SplitRow[] =>
    list.map((x) => ({ key: x.name, name: label(x.name), value: x.sessions, cells: [num(x.sessions), ...(sales ? [num(x.purchases), money(x.revenue, currency)] : [])] }));
  const unassigned = r.channels.find((c) => c.name === "Unassigned");
  const share = unassigned && t.sessions ? unassigned.sessions / t.sessions : 0;
  const trend = siteTrend(r);
  const euros = (v: number) => headlineMoney(v, currency);

  return (
    <>
      <PageSection
        quiet
        id="website"
        title="Analytics"
        description={[
          `${name ? `${name}, from` : "From"} Google Analytics`, compared,
          r.range.to < to ? `numbers end on ${dayYear(r.range.to)}, as the next day isn't over yet in ${r.timeZone} time` : null,
        ].filter(Boolean).join(" · ")}
      />
      {short ? <Notice>Totals cover {span({ from: firstDay, to: r.range.to })} only. Google Analytics has nothing older.</Notice> : null}
      {idle.length ? (
        <Notice tone="warning">
          Many visits in {LIST.format(idle.map((m) => MONTH.format(new Date(`${m}-01T00:00:00Z`))))} did nothing on the site and may be automated, so visits are higher and the engaged rate is lower than they really are.
        </Notice>
      ) : null}
      {idleBefore ? <Notice tone="warning">Many visits in the days compared with ({span(r.previousRange)}) did nothing on the site and may be automated. That is why the change looks so big.</Notice> : null}

      <AnalyticsMetricGrid count={sales ? 6 : 4} label="Website figures">
        <AnalyticsMetricCard fit label={SITE_WORDS.sessions} value={t.sessions} before={p ? num(p.sessions) : undefined} delta={change(t.sessions, p?.sessions)} />
        <AnalyticsMetricCard fit label={SITE_WORDS.users} value={t.users} before={p ? num(p.users) : undefined} delta={change(t.users, p?.users)} />
        <AnalyticsMetricCard fit label={SITE_WORDS.newUsers} value={t.newUsers} before={p ? num(p.newUsers) : undefined} delta={change(t.newUsers, p?.newUsers)} />
        <AnalyticsMetricCard fit label={SITE_WORDS.engagementRate} value={t.engagementRate} format={pct} missing="No visits" before={p ? pct(p.engagementRate) : undefined} />
        {sales ? (
          <>
            <AnalyticsMetricCard fit label={SITE_SALES.purchases} value={t.purchases} before={p ? num(p.purchases) : undefined} delta={change(t.purchases, p?.purchases)} />
            <AnalyticsMetricCard fit label={SITE_SALES.revenue} value={t.revenue} format={euros} before={p ? headlineMoney(p.revenue, currency) : undefined} delta={change(t.revenue, p?.revenue)} />
          </>
        ) : null}
      </AnalyticsMetricGrid>

      <ChartCard label={`Website numbers per ${trend.weekly ? "week" : "day"}`}>
        <TrendPanel id="website" heading="h2" table={siteTrend(r, false)} {...trend} partialKey={trend.weekly ? "Lighter: a week not all in range, or not over yet" : "Lighter: the day isn't over yet"} />
        <p className="text-xs text-muted-foreground">
          {r.timeZone ? `Days are in ${r.timeZone} time, and yesterday's numbers can still grow. ` : ""}An engaged visit lasted over 10 seconds, saw two pages or more, or ended in a key action.
          {sales ? " Google Analytics and Meta each claim the same sales in their own way, so never add their purchases together. The shop's own total is under Sales." : ""}
        </p>
      </ChartCard>

      <PageSection {...SITE_CHANNELS} className="flex flex-col gap-4">
        <Shares title="Channels" nameHead="Channel" columns={columns} rows={rows(r.channels)} total={t.sessions} />
        {share >= 0.2 ? (
          <p className="text-sm">
            {Math.round(share * 100)}% of visits are &ldquo;Unassigned&rdquo;: Google couldn&apos;t tell where they came from. That usually means links in ads, emails or posts carry no campaign tags (UTM), or tags Google doesn&apos;t know.
          </p>
        ) : null}
      </PageSection>

      {search}

      {/* Two to a row once each has about 30rem. */}
      <div className={cn(PAIR, r.steps && TWO)}>
      {r.steps ? (
        <PageSection id="website-steps" title="Steps to a purchase" description="People can skip a step (buying without the cart), so a later step can be larger.">
          <StepFunnel title="People at each step" unit="people" first="of those who looked" empty="Nobody looked at a product in these days." steps={r.steps.map((s) => ({ key: s.step, name: STEP[s.step], count: s.users }))} />
        </PageSection>
      ) : null}

      <PageSection id="website-devices" title="Devices">
        <Shares title="Devices" nameHead="Device" columns={columns} rows={rows(r.devices, (n) => DEVICE[n] ?? n)} total={t.sessions} />
      </PageSection>

      </div>

      <div className={cn(PAIR, TWO, "items-start")}>
      <PageSection id="website-pages" title="Landing pages" description="The first page of a visit, top 10.">
        <SplitTable hideTitle title="Landing pages" nameHead="Page" columns={columns} rows={rows(r.pages)} />
      </PageSection>

      <PageSection id="website-countries" title="Top countries">
        <SplitTable hideTitle title="Countries" nameHead="Country" columns={columns} rows={rows(r.countries)} />
      </PageSection>
      </div>
    </>
  );
}

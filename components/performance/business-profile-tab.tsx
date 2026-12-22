"use client";

import { useCallback } from "react";
import Link from "next/link";
import { rangeLabel } from "@/components/data/date-range";
import { DayBars } from "@/components/data/day-bars";
import { COUNT } from "@/components/data/trend-chart";
import { trendPoints } from "@/components/data/trend-days";
import { ChartCard, TrendPanel, type Trend } from "@/components/data/trend-panel";
import { BUSINESS, BUSINESS_WORDS, NEW_REVIEWS, ReportSkeleton } from "@/components/performance/performance-skeletons";
import { ApiError } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { AnalyticsMetricCard, AnalyticsMetricGrid } from "@/components/social/analytics/analytics-metric-card";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { useReveal } from "@/components/ui/skeleton";
import { addDays, change, useFirstDay, useReloadOnFocus, zoneToday, type DateRange } from "@/lib/data-api";
import { businessApi, type BusinessMetrics, type BusinessSummaryDto } from "@/lib/google-business";
import { cn } from "@/lib/utils";

type Shown = Extract<BusinessSummaryDto, { hasLocation: true }>;
const num = (n: number) => n.toLocaleString();
const KEYS = Object.keys(BUSINESS_WORDS) as (keyof BusinessMetrics)[];
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayText = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));
/** Days in the new-reviews chart (the server's copy holds 28). */
const REVIEW_DAYS = 28;

/**
 * The Business Profile's numbers (GET google/business/summary: the last 28 days stored, older ones read live from
 * Google). The server answers 404 while its sync switch is off: the tab then says so instead of an error. As the Website
 * tab: reloads on focus (a failure counts, so a refusing Google isn't asked again at once), no poll of its own, and the
 * last figures stay dimmed while a new range loads.
 */
export function BusinessProfileTab({ workspaceId, brandId, range, canManage, onFirstDay }: { workspaceId: string; brandId: string; range: DateRange; canManage: boolean; onFirstDay?: (day: string) => void }) {
  const { from, to } = range;
  const asked = `${from}:${to}`;
  const fetcher = useCallback(
    () =>
      businessApi.summary(workspaceId, brandId, { from, to }).then(
        (dto) => ({ dto: dto as BusinessSummaryDto | null, asked, range: { from, to } }),
        (e: unknown) => {
          if (e instanceof ApiError && e.status === 404) return { dto: null, asked, range: { from, to } };
          throw e;
        },
      ),
    [workspaceId, brandId, from, to, asked],
  );
  const { state, reload } = useLoad(fetcher);
  useReloadOnFocus(reload, state, { failures: true });
  const dto = state.kind === "ready" ? state.data.dto : null;
  useFirstDay(dto?.hasLocation ? dto.earliest : null, onFirstDay);
  const reveal = useReveal(state.kind === "loading");

  if (state.kind === "loading") return <ReportSkeleton view="business-profile" />;
  if (state.kind === "forbidden") return <p className="text-sm text-muted-foreground">You can&apos;t see Business Profile numbers.</p>;
  if (state.kind === "error") {
    return (
      <PageSection {...BUSINESS}>
        <LoadError message={state.message} onRetry={reload} problem={{ cause: state.cause, canManage }} />
      </PageSection>
    );
  }
  const { dto: d } = state.data;
  if (!d) {
    return (
      <PageSection {...BUSINESS}>
        <p className="text-sm text-muted-foreground">Business Profile numbers aren&apos;t switched on yet. They show here once Google gives us access.</p>
      </PageSection>
    );
  }
  if (!d.hasLocation) {
    return (
      <PageSection {...BUSINESS}>
        <p className="text-sm text-muted-foreground">
          No Google Business Profile is connected.{" "}
          {canManage ? <Link href="/connections" className="font-medium text-foreground underline underline-offset-2">Connect it in Connections</Link> : "Ask someone who manages connections to connect it."}
        </p>
      </PageSection>
    );
  }
  const stale = state.data.asked !== asked;
  return (
    <div aria-busy={stale || undefined} className={cn("@container/site flex flex-col gap-4 transition-opacity", stale && "opacity-50", reveal)}>
      <BusinessReport r={d} asked={state.data.range} />
    </div>
  );
}

/** The days (or weeks) of the 5 numbers as the trend charts draw them; a day Google didn't return is a gap. */
export function businessTrend(r: Shown, weeks?: boolean): Trend & { weekly: boolean } {
  const held = new Map(r.days.map((x) => [x.day, x]));
  const zero: BusinessMetrics = { calls: 0, directions: 0, websiteClicks: 0, searchViews: 0, mapsViews: 0 };
  const { weekly, days, rows } = trendPoints<BusinessMetrics>(
    r.range,
    (day) => ({ row: held.get(day) ?? null, missing: day < r.earliest ? "Older than Google keeps" : "Google sent no numbers for this day" }),
    (list) => list.reduce((t, x) => Object.fromEntries(KEYS.map((k) => [k, t[k] + x[k]])) as BusinessMetrics, zero),
    weeks,
  );
  return {
    weekly,
    days,
    figures: KEYS.map((k) => ({ key: k, label: BUSINESS_WORDS[k], values: rows.map((x) => x && x[k]), total: `${num(r.totals[k])} in all`, ...COUNT })),
  };
}

/** The 28 days ending today in the brand's zone, each with its count of new reviews (a day without any is a real 0). */
export function reviewDays(n: Shown["newReviews"], now = new Date()) {
  const today = zoneToday(n.zone, now);
  const counts = new Map(n.days.map((x) => [x.day, x.count]));
  return Array.from({ length: REVIEW_DAYS }, (_, i) => {
    const day = addDays(today, i - (REVIEW_DAYS - 1));
    return { day, value: counts.get(day) ?? 0 };
  });
}

/** About how many months Google keeps, from the oldest day it is asked for. */
const monthsKept = (earliest: string, now: Date) => Math.max(1, Math.round((now.getTime() - Date.parse(`${earliest}T00:00:00Z`)) / (30.44 * 86_400_000)));

/** The report itself: pure given its numbers (exported for tests). `asked`: the range the page asked for, before the server clamped it. */
export function BusinessReport({ r, asked, now = new Date() }: { r: Shown; asked: DateRange; now?: Date }) {
  const t = r.totals;
  const p = r.previousCovered ? r.previous : null;
  const clamped = r.range.from > asked.from;
  const trend = businessTrend(r);
  const about = [r.locationName ? `${r.locationName}, from Google` : null, p ? `compared with ${rangeLabel(r.previousRange)}` : "no comparison: Google doesn't have the days before"].filter(Boolean).join(" · ");
  return (
    <>
      <PageSection quiet {...BUSINESS} description={about} />
      {clamped ? <Notice>Google keeps about {monthsKept(r.earliest, now)} months of these numbers, so they start on {dayText(r.range.from)}.</Notice> : null}
      {r.dataFrom && r.dataFrom > r.range.from ? <Notice>Google has numbers from {dayText(r.dataFrom)} only in these days.</Notice> : null}
      <AnalyticsMetricGrid count={KEYS.length} label="Business Profile figures">
        {KEYS.map((k) => (
          <AnalyticsMetricCard key={k} fit label={BUSINESS_WORDS[k]} value={t[k]} before={p ? num(p[k]) : undefined} delta={p ? change(t[k], p[k]) : undefined} />
        ))}
      </AnalyticsMetricGrid>
      <ChartCard label={`Business Profile numbers per ${trend.weekly ? "week" : "day"}`}>
        <TrendPanel id="business-profile" heading="h2" table={businessTrend(r, false)} {...trend} dataFrom={r.dataFrom} partialKey="Lighter: a week not all in range" />
        <p className="text-xs text-muted-foreground">Google adds the last few days late, so they can still grow. Views count phone and computer together.</p>
      </ChartCard>
      <NewReviews n={r.newReviews} now={now} />
    </>
  );
}

function NewReviews({ n, now }: { n: Shown["newReviews"]; now: Date }) {
  return (
    <PageSection {...NEW_REVIEWS} description={n.copySyncedAt ? `${num(n.total)} in all · days in ${n.zone} time` : undefined}>
      {n.copySyncedAt ? (
        <DayBars days={reviewDays(n, now)} what="new reviews" title={NEW_REVIEWS.title} />
      ) : (
        <p className="text-sm text-muted-foreground" role="status">Counting reviews… The first count shows after the next daily sync.</p>
      )}
    </PageSection>
  );
}

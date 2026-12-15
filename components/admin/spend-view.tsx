import { notFound } from "next/navigation";
import type { AdminCredits, AdminSpend, DateRange } from "@/shared";
import { CreditsReport } from "@/components/admin/credits-report";
import { RANGE_PROBLEM, readRange, type RangeQuery } from "@/components/admin/overview-range";
import { ChangeLine, OverviewStat } from "@/components/admin/overview-stat";
import { RangeForm } from "@/components/admin/range-form";
import { SpendChart } from "@/components/admin/spend-chart";
import { SpendTables } from "@/components/admin/spend-tables";
import { day, fxOf, Segmented, withQuery, type Fx } from "@/components/admin/ui";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { serverRead } from "@/lib/server-fetch";

const dollars = (v: number) => `$${v.toFixed(v >= 100 || v === 0 ? 0 : v >= 1 ? 2 : 4)}`;
const rupees = (v: number, fx: Fx) => (fx && v ? `₹${(v * fx.rate).toFixed(v * fx.rate >= 100 ? 0 : 2)}` : undefined);

export type SpendQuery = RangeQuery & { tests?: string; view?: string };
/** A report's period in words ("last 7 days") and what it is compared with ("previous 7 days"). */
export type Period = { span: string; versus: string };

/** Usage & Spend for the platform (no workspaceId) or one workspace: the dates, then what it cost us or the credits it used (`?view=credits`). */
export async function SpendView({ path, query, workspaceId }: { path: string; query: SpendQuery; workspaceId?: string }) {
  const dates = readRange(query, undefined, true);
  const credits = query.view === "credits";
  const tests = !workspaceId && !credits && query.tests === "1" ? "1" : undefined;
  const keep = { view: credits ? "credits" : undefined, tests };
  // The server works out the presets' days itself, so its clock decides what today is.
  const read = { ...dates.params, tests, workspaceId };
  const [spend, ledger] = await Promise.all([
    credits ? null : serverRead<AdminSpend>(withQuery("/api/v1/admin/spend", {}, read)),
    credits ? serverRead<AdminCredits>(withQuery("/api/v1/admin/credits", {}, read)) : null,
  ]);
  const failed = [spend, ledger].find((r) => r && !r.ok);
  const status = failed && !failed.ok ? failed.status : null;
  if (status === 403 || status === 404) notFound();

  const period = (range: DateRange | null): Period => ({
    span: !range ? "all time" : dates.preset ? `last ${dates.preset} days` : range.from === range.to ? day(range.from) : `${day(range.from)} to ${day(range.to)}`,
    versus: dates.versus,
  });

  return (
    <>
      <RangeForm path={path} view={dates} problem={status === 422 ? RANGE_PROBLEM : undefined} keep={keep} allTime />
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Show" options={[{ value: "", label: "Spend" }, { value: "credits", label: "Credits" }]} value={keep.view ?? ""} href={(v) => withQuery(path, dates.params, { view: v || undefined })} />
        {workspaceId || credits ? null : (
          <Segmented
            label="Test runs"
            options={[{ value: "", label: "Customers only" }, { value: "1", label: "With test runs" }]}
            value={tests ?? ""}
            href={(v) => withQuery(path, dates.params, { tests: v || undefined })}
          />
        )}
      </div>
      {status !== null && status !== 422 ? <Notice tone="error">Couldn&rsquo;t load {credits ? "the credits" : "usage and spend"}. Reload the page to try again.</Notice> : null}
      {spend?.ok ? <SpendReport s={spend.data} period={period(spend.data.range)} platform={!workspaceId} tests={!!tests} /> : null}
      {ledger?.ok ? <CreditsReport c={ledger.data} period={period(ledger.data.range)} platform={!workspaceId} /> : null}
    </>
  );
}

function SpendReport({ s, period: { span, versus }, platform, tests }: { s: AdminSpend; period: Period; platform: boolean; tests: boolean }) {
  const fx = fxOf(s.usdInr);
  const total = s.aiUsd + s.apiUsd;
  const title = `Spend per day, ${span}`;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <OverviewStat label="Spend" value={dollars(total)} hint={rupees(total, fx)}>
          {s.change ? <ChangeLine change={s.change.usd.changePct} versus={versus} /> : null}
        </OverviewStat>
        <OverviewStat label="AI calls" value={s.calls.toLocaleString("en")} hint={`Cost: ${dollars(s.aiUsd)}`}>
          {s.change ? <ChangeLine change={s.change.calls.changePct} versus={versus} /> : null}
        </OverviewStat>
        <OverviewStat label="Other paid API calls" value={s.apiCalls.toLocaleString("en")} hint={`${dollars(s.apiUsd)} (Google Places, Twilio)`}>
          {s.change ? <ChangeLine change={s.change.apiCalls.changePct} versus={versus} /> : null}
        </OverviewStat>
        <OverviewStat label="Input read from cache" value={s.input ? `${Math.round((100 * s.cached) / s.input)}%` : "–"} hint={`of ${s.input.toLocaleString("en")} input tokens`} />
      </div>
      {s.unpriced ? (
        <Notice>
          {s.unpriced.toLocaleString("en")} AI {s.unpriced === 1 ? "call" : "calls"} in this period {s.unpriced === 1 ? "has" : "have"} no recorded cost: {s.unpriced === 1 ? "it was" : "they were"} made before 29 October 2026, or by a model without a price in AI Models. {s.unpriced === 1 ? "It counts as a call but isn’t" : "They count as calls but aren’t"} in the spend.
        </Notice>
      ) : null}

      <PageSection id="trend" title={title} description={`${platform ? (tests ? "Customers and test runs. " : "Customers only. ") : ""}AI calls plus other paid APIs, at list price; hover a day for the split.`}>
        <SpendChart days={s.days} fx={fx} title={title} />
      </PageSection>
      <SpendTables s={s} fx={fx} platform={platform} />
    </>
  );
}

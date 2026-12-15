import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OVERVIEW_MAX_DAYS, type AdminOverview as Overview, type AdminTrend, type TrendMetric } from "@/shared";
import { HealthRows, HealthSkeleton } from "@/components/admin/health-rows";
import { LogTable } from "@/components/admin/log-table";
import { readOverview, type OverviewQuery } from "@/components/admin/overview-range";
import { OverviewRangeForm } from "@/components/admin/overview-range-form";
import { ChangeLine, OverviewStat } from "@/components/admin/overview-stat";
import { DayChart } from "@/components/admin/spend-chart";
import { Ago, Empty, fxOf, Money, Segmented, Table, withQuery, type Fx } from "@/components/admin/ui";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { consoleTitle } from "@/lib/console-title";
import { serverRead } from "@/lib/server-fetch";
import { cn } from "@/lib/utils";

export const generateMetadata = consoleTitle("Platform admin");

const count = (v: number) => v.toLocaleString("en");
const dollars = (v: number) => `$${v.toFixed(v >= 100 || v === 0 ? 0 : v >= 1 ? 2 : 4)}`;
const rupees = (v: number, fx: Fx) => (fx && v ? ` (₹${(v * fx.rate).toFixed(v * fx.rate >= 100 ? 0 : 2)})` : "");
const more = "text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline pointer-coarse:py-3.5";

const TRENDS: Record<TrendMetric, { label: string; title: string; unit: string; about: string; empty: string }> = {
  ai: { label: "AI usage", title: "AI usage per day", unit: "AI calls", about: "AI calls each day.", empty: "No AI calls in this period." },
  active: { label: "Active users", title: "Active users per day", unit: "active users", about: "People who opened a page each day, platform admins left out.", empty: "No one opened a page in this period." },
  workspaces: { label: "Workspaces", title: "Workspaces at the end of each day", unit: "workspaces", about: "Workspaces at the end of each day.", empty: "No workspaces in this period." },
};

/** The console's front page. Each part that fails says so in its own place; the rest of the page still shows. */
export default async function AdminOverview({ searchParams }: { searchParams: Promise<OverviewQuery> }) {
  const view = readOverview(await searchParams);
  const [overview, trend] = await Promise.all([
    serverRead<Overview>(withQuery("/api/v1/admin/overview", {}, view.range)),
    serverRead<AdminTrend>(withQuery("/api/v1/admin/overview/trend", {}, { metric: view.metric, ...view.range })),
  ]);
  // Every server version has this route: 403 or 404 here means the person is no longer a platform admin.
  if (!overview.ok && (overview.status === 403 || overview.status === 404)) notFound();

  const refused = [overview, trend].some((r) => !r.ok && r.status === 422);
  // Our own words: the server's are for whoever calls the API.
  const problem = refused ? `These dates can’t be used. Pick a first day on or before the last one, up to today, and at most ${OVERVIEW_MAX_DAYS} days.` : undefined;
  const shown = TRENDS[view.metric];

  return (
    <>
      <PageHeader eyebrow="Platform admin" title="Overview" />
      <OverviewRangeForm view={view} problem={problem} />

      {problem ? null : !overview.ok ? (
        <Notice tone="error">Couldn&rsquo;t load the figures, top workspaces and recent activity. Reload the page to try again.</Notice>
      ) : !overview.data.figures ? (
        <Notice>The figures, top workspaces and recent activity are not available yet: the server is older than this page.</Notice>
      ) : (
        <Figures o={overview.data} versus={view.versus} />
      )}

      {/* Side by side, both cards are as tall as the taller one. The least height leaves room for a few wrapped lines in
          the health rows, so the page doesn't move when they replace their skeleton. */}
      <div className={cn("grid gap-6 xl:grid-cols-3", !problem && trend.ok && "xl:min-h-120")}>
        {problem ? null : (
          <div className="grid min-w-0 xl:col-span-2">
            <PageSection
              id="trend"
              title="Trend"
              description={shown.about}
              actions={
                <Segmented
                  label="Trend"
                  options={Object.entries(TRENDS).map(([value, t]) => ({ value, label: t.label }))}
                  value={view.metric}
                  // The hash: each choice is a page load, which would otherwise jump back to the top.
                  href={(v) => `${withQuery("/admin", view.params, { metric: v === "ai" ? undefined : v })}#trend-h`}
                />
              }
            >
              {trend.ok ? (
                <div className="flex flex-col gap-3">
                  {trend.data.note ? <p className="text-meta text-muted-foreground">{trend.data.note}</p> : null}
                  {/* No days and a note: they are past what is kept, which is not the same as nothing having happened. */}
                  {trend.data.note && !trend.data.days.length ? null : (
                    <DayChart bare height={330} points={trend.data.days} title={shown.title} unit={shown.unit} total={view.metric === "ai"} empty={shown.empty} />
                  )}
                </div>
              ) : trend.status === 404 ? (
                <Notice>Not available yet: the server is older than this page and has no trend.</Notice>
              ) : (
                <Notice tone="error">Couldn&rsquo;t load the trend. Reload the page to try again.</Notice>
              )}
            </PageSection>
          </div>
        )}
        <PageSection id="health" title="Platform health">
          <Suspense fallback={<HealthSkeleton />}>
            <HealthRows />
          </Suspense>
        </PageSection>
      </div>

      {!problem && overview.ok && overview.data.figures ? <Lists o={overview.data} /> : null}
    </>
  );
}

function Figures({ o, versus }: { o: Overview; versus: string }) {
  const { workspaces, users, aiCalls, aiUsd } = o.figures;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <OverviewStat href="/admin/workspaces" label="Workspaces" value={count(workspaces.value)}>
        <ChangeLine change={workspaces.changePct} versus={versus} />
      </OverviewStat>
      <OverviewStat href="/admin/people" label="Users" value={count(users.value)}>
        <ChangeLine change={users.changePct} versus={versus} />
      </OverviewStat>
      <OverviewStat href="/admin/spend" label="AI calls" value={count(aiCalls.value)} hint={`Our cost: ${dollars(aiUsd.value)}${rupees(aiUsd.value, fxOf(o.usdInr))}`}>
        <ChangeLine change={aiCalls.changePct} versus={versus} />
      </OverviewStat>
      <OverviewStat label="Platform revenue" value="Not available yet" muted hint="No payments recorded" />
    </div>
  );
}

function Lists({ o }: { o: Overview }) {
  const fx = fxOf(o.usdInr);
  return (
    <>
      <PageSection id="top" title="Top workspaces" description="The five that cost us most in this period." actions={<Link href="/admin/workspaces" className={more}>All workspaces</Link>}>
        <Table
          bare={o.topWorkspaces.length > 0}
          head={["Workspace", "Plan", "Users", "AI calls", "Our cost", "Last active"]}
          numeric={[2, 3, 4, 5]}
          empty="No workspaces yet."
          rows={o.topWorkspaces.map((w) => [
            <Link key="n" href={`/admin/workspaces/${w.id}`} prefetch={false} className="font-medium underline-offset-4 hover:underline">
              {w.name}
            </Link>,
            w.plan ? <span key="p" className="capitalize">{w.plan}</span> : <span key="p" className="text-muted-foreground">No plan</span>,
            count(w.members),
            w.aiCalls ? count(w.aiCalls) : <Empty key="c" />,
            <Money key="m" usd={w.usd} fx={fx} />,
            <Ago key="a" at={w.lastActive} />,
          ])}
        />
      </PageSection>
      <PageSection id="activity" title="Recent activity" description="The newest entries in the audit log, whatever the dates above." actions={<Link href="/admin/logs" className={more}>All logs</Link>}>
        <LogTable kind="audit" rows={o.recent} fx={fx} platform words bare={o.recent.length > 0} />
      </PageSection>

      <footer className="flex max-w-prose flex-col gap-1 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
        <p>Workspaces: a deleted workspace leaves no record, so past counts cover only those that still exist.</p>
        <p>Users: active accounts, by their current status. Invited, suspended, deleted and platform admin accounts aren’t counted.</p>
        <p>AI calls: test runs aren’t counted. One request can make several calls.</p>
        <p>
          Our cost is the list price of AI calls (for top workspaces, other paid APIs too), not revenue{fx ? `. Rupees at ₹${fx.rate.toFixed(2)} per dollar` : ""}.
        </p>
        <p>All days are UTC.</p>
      </footer>
    </>
  );
}

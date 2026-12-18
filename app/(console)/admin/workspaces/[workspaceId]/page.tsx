import Link from "next/link";
import type { AdminLogsResponse, AdminSpend, AdminWorkspaceDetail } from "@/shared";
import { AllowX } from "@/components/admin/allow-x";
import { ChangePlan } from "@/components/admin/change-plan";
import { LogTable } from "@/components/admin/log-table";
import { SECTIONS, STATS } from "@/components/admin/page-words";
import { PlanCard } from "@/components/admin/plan-card";
import { SpendChart } from "@/components/admin/spend-chart";
import { fxOf, Section, Stat, withQuery, type Fx } from "@/components/admin/ui";
import { PageSection } from "@/components/ui/page-section";
import { consoleTitle } from "@/lib/console-title";
import { api, serverFetch } from "@/lib/server-fetch";

export const generateMetadata = consoleTitle("Workspace · Platform admin");

const dollars = (v: number) => `$${v.toFixed(v >= 100 ? 0 : v >= 1 ? 2 : 4)}`;
const rupees = (v: number, fx: Fx) => (fx ? `₹${(v * fx.rate).toFixed(v * fx.rate >= 100 ? 0 : 2)}` : null);
const more = "text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

export default async function AdminWorkspaceOverview({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const [d, spend, activity, runs] = await Promise.all([
    serverFetch<AdminWorkspaceDetail>(api`/api/v1/admin/workspaces/${workspaceId}`),
    serverFetch<AdminSpend>(withQuery("/api/v1/admin/spend", {}, { workspaceId })), // the default period is the last 30 days
    // The newest rows however old, not the Logs page's default 30 days.
    serverFetch<AdminLogsResponse>(withQuery("/api/v1/admin/logs", {}, { workspaceId, days: "all" })),
    serverFetch<AdminLogsResponse>(withQuery("/api/v1/admin/logs", {}, { workspaceId, log: "runs", days: "all" })),
  ]);
  const fx = fxOf(spend.usdInr);
  const base = `/admin/workspaces/${workspaceId}`;
  const s30 = spend.aiUsd + spend.apiUsd;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat href={`${base}/people`} label={STATS.workspace.people} value={d.members.length.toLocaleString("en")} hint={d.invitations.length ? `${d.invitations.length} invitation${d.invitations.length === 1 ? "" : "s"} pending` : "no invitations pending"} />
        <Stat href={`${base}/projects`} label={STATS.workspace.projects} value={d.brands.length.toLocaleString("en")} hint={`${d.credits.toLocaleString("en")} credits left`} />
        <Stat href={`${base}/spend`} label={STATS.workspace.spend} value={dollars(s30)} hint={rupees(s30, fx) ?? undefined} />
        <Stat href={`${base}/logs?log=calls`} label={STATS.workspace.calls} value={spend.calls.toLocaleString("en")} hint={`${spend.apiCalls.toLocaleString("en")} other paid API calls`} />
      </div>

      <PlanCard
        subscription={d.subscription}
        credits={d.credits}
        unlimited={d.unlimited}
        x={{ allowed: d.xAllowed, spend: d.xSpend }}
        actions={
          <span className="flex flex-wrap gap-2">
            {/* A server older than this page sends no plans to choose from. */}
            {d.plans ? <ChangePlan workspace={d.workspace} subscription={d.subscription} unlimited={d.unlimited} plans={d.plans} /> : null}
            <AllowX workspace={d.workspace} allowed={d.xAllowed} />
          </span>
        }
      />

      <PageSection {...SECTIONS.workspaceTrend}>
        <SpendChart days={spend.days} fx={fx} title={`${d.workspace.name}: spend per day, last 30 days`} />
      </PageSection>

      <div className="flex flex-col gap-6">
        <Section {...SECTIONS.latest}>
          <LogTable kind="audit" rows={activity.rows.slice(0, 8)} fx={fx} />
          <Link href={`${base}/logs`} className={more}>
            Audit log
          </Link>
        </Section>
        <Section {...SECTIONS.runs}>
          <LogTable kind="runs" rows={runs.rows.slice(0, 8)} fx={fx} />
          <Link href={`${base}/logs?log=runs`} className={more}>
            All agent runs
          </Link>
        </Section>
      </div>
    </>
  );
}

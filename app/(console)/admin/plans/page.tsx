import Link from "next/link";
import { ADMIN_PAGE_SIZE, type AdminPlans } from "@/shared";
import { AllowX } from "@/components/admin/allow-x";
import { ChangePlan } from "@/components/admin/change-plan";
import { OverviewStat } from "@/components/admin/overview-stat";
import { SECTIONS, TABLES } from "@/components/admin/page-words";
import { planPeriod, PlanStatus } from "@/components/admin/plan-card";
import { Empty, PlanName, Table, withQuery } from "@/components/admin/ui";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { Pagination } from "@/components/ui/pagination";
import { consoleTitle } from "@/lib/console-title";
import { planName } from "@/lib/plan-name";
import { serverFetch } from "@/lib/server-fetch";

export const generateMetadata = consoleTitle("Plans & Billing · Platform admin");

const PATH = "/admin/plans";
const count = (n: number) => n.toLocaleString("en");
const link = "underline underline-offset-4 hover:text-foreground";

export default async function AdminPlansPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const p = await serverFetch<AdminPlans>(withQuery("/api/v1/admin/plans", {}, { page: (await searchParams).page }));
  const { page } = p;

  return (
    <>
      <PageHeader eyebrow="Platform admin" title="Plans & Billing" />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {p.plans.map((x) => (
          <OverviewStat key={x.id} label={planName(x.id)} value={count(x.workspaces)} hint={`${count(x.credits)} credits every 30 days`} />
        ))}
        <OverviewStat label="No plan" value={count(p.withoutPlan)} hint="Never had one, or it was canceled. Unlimited workspaces aren’t counted." />
      </div>

      <PageSection {...SECTIONS.plans}>
        <div className="flex flex-col gap-4">
          {page > 1 && !p.rows.length ? <Link href={PATH} className={`text-sm ${link}`}>Go to page 1</Link> : null}
          <Table
            {...TABLES.plans}
            bare={p.rows.length > 0}
            empty={page > 1 ? "No results on this page." : "No workspace has had a plan yet."}
            rows={p.rows.map((r) => [
              <Link key="w" href={`/admin/workspaces/${r.workspaceId}`} prefetch={false} className="font-medium underline-offset-4 hover:underline">
                {r.workspace}
              </Link>,
              <PlanName key="p" id={r.unlimited && r.status === "CANCELED" ? null : r.plan} unlimited={r.unlimited} />,
              r.unlimited && r.status === "CANCELED" ? <Empty key="s" /> : <PlanStatus key="s" status={r.status} />,
              <span key="d" className="whitespace-nowrap">{planPeriod(r)}</span>,
              count(r.granted),
              r.spent ? count(r.spent) : <Empty key="u" />,
              count(r.credits),
              r.xAllowed ? "Allowed" : <span key="x" className="text-muted-foreground">Not allowed</span>,
              <span key={r.workspaceId} className="inline-flex flex-wrap justify-end gap-2">
                <ChangePlan workspace={{ id: r.workspaceId, name: r.workspace }} subscription={r} unlimited={r.unlimited} plans={p.plans} />
                <AllowX workspace={{ id: r.workspaceId, name: r.workspace }} allowed={r.xAllowed} />
              </span>,
            ])}
          />
          <Pagination label="Pages of plans" page={page} totalPages={p.pages} total={p.total} pageSize={ADMIN_PAGE_SIZE} shown={p.rows.length} link={PATH} />
        </div>
      </PageSection>

      <PageSection id="billing" title="Billing" description="Not available yet: no payments are recorded. Plans are set by hand on this page." />
    </>
  );
}

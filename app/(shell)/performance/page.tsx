import { Gauge } from "lucide-react";
import { redirect } from "next/navigation";
import { AuditBoard } from "@/components/performance/audit-board";
import { PerformanceTabs } from "@/components/performance/performance-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { featureOn } from "@/lib/features";
import { getShell } from "@/lib/server-fetch";
import { navFor } from "@/lib/nav";
import { adsRedirect, viewsFor } from "@/lib/report-views";
import { CONNECTIONS_READ } from "@/shared";

export const metadata = { title: navFor("/performance").title };

export default async function PerformancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  // Google Ads and Meta Ads moved to the Performance report (2026-12-14): old links and bookmarks land there.
  const moved = adsRedirect(q);
  if (moved) redirect(moved);
  const shell = await getShell();
  if (!shell.activeWorkspaceId || !shell.activeBrandId) {
    return (
      <div className="mx-auto max-w-5xl">
        <EmptyState
          size="hero"
          headingLevel="h1"
          icon={Gauge}
          title="Pick a brand to see its performance."
          description="SEO and AI-visibility reports are per brand. Choose one from the switcher above."
        />
      </div>
    );
  }

  const w = shell.activeWorkspaceId;
  const b = shell.activeBrandId;
  const can = (key: string) => shell.brandPermissions.includes(key);
  const reports = (bare: boolean) => (
    <AuditBoard
      key={b}
      workspaceId={w}
      brandId={b}
      canReadAgents={can("agents.read")}
      canMakeTasks={featureOn("tasks", w) && can("tasks.manage")}
      canSeeHistory={featureOn("data", w) && can("analytics.read")}
      canWriteBriefs={featureOn("tasks", w) && can("tasks.manage") && can("analytics.read")}
      canWriteArticles={featureOn("blog", w) && can("content.create")}
      bare={bare}
    />
  );
  // Each data tab needs its flag and its read permission (the server checks the permission again on every route).
  const seesSales = featureOn("sales", w) && can("crm.read");
  const tabs = viewsFor({ data: featureOn("data", w) && can("analytics.read"), sales: seesSales });
  if (tabs.length === 1) return reports(false);

  return (
    <PerformanceTabs
      key={b}
      page="growth"
      workspaceId={w}
      brandId={b}
      brandName={shell.brands.find((x) => x.id === b)?.displayName ?? null}
      tabs={tabs}
      initialRange={{ from: q.from, to: q.to }}
      canManage={can("integrations.manage")}
      canSeeConnections={CONNECTIONS_READ.some(can)}
      canSetBudgets={can("commercial.manage")}
      canMakeTasks={featureOn("tasks", w) && can("tasks.manage")}
      canWriteArticles={featureOn("blog", w) && can("content.create")}
      seesSales={seesSales}
      reports={reports(true)}
    />
  );
}

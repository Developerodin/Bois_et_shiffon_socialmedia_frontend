"use client";

import { SearchX } from "lucide-react";
import { CompetitorCatalogue } from "@/components/products/competitor-catalogue";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadFailed } from "@/components/ui/load-failed";
import { PageHeader } from "@/components/ui/page-header";
import { useView, ViewSwitch } from "@/components/workspace/competitor-page-loading";
import { CompetitorView, SiteLine, useCompetitors } from "@/components/workspace/competitors-panel";

const TITLE = "Competitors";

/** /competitors/:id: a competitor's audit (as in the peek) or, with ?view=catalogue, its products. */
export function CompetitorPage({ workspaceId, brandId, id, perms }: { workspaceId: string; brandId: string; id: string; perms: string[] }) {
  const base = `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/brands/${encodeURIComponent(brandId)}`;
  const canRun = perms.includes("agents.run");
  const view = useView();
  const { data, failed, reload } = useCompetitors(base);
  const times = useBrandTimes(base);
  const c = data?.competitors.find((x) => x.id === id);

  if (!c && (data || failed))
    return (
      <div className="flex w-full flex-col gap-5">
        <PageHeader title={TITLE} />
        {data ? (
          <EmptyState icon={SearchX} title="Competitor not found" description="This business doesn’t track it, or not any more." />
        ) : (
          <LoadFailed what="this competitor" onRetry={() => void reload()} className="py-6" />
        )}
      </div>
    );

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader title={c?.name ?? TITLE} />
      <ViewSwitch view={view} />
      {view === "catalogue" ? (
        <CompetitorCatalogue base={`${base}/competitors/${encodeURIComponent(id)}`} site={c?.domain ?? "their website"} link={c ? <SiteLine domain={c.domain} url={`https://${c.domain}`} checked={null} times={times} /> : null} />
      ) : (
        <Card>
          <CompetitorView base={base} canRun={canRun} id={id} full />
        </Card>
      )}
    </div>
  );
}

"use client";

import { SearchX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { CompetitorCatalogue } from "@/components/products/competitor-catalogue";
import { CATALOGUE, CatalogueSkeleton } from "@/components/products/products-skeletons";
import { Control, Line } from "@/components/settings/settings-skeletons";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { LoadingArea } from "@/components/ui/skeleton";
import { CompetitorView, FreshAudit, SiteLine, StaleNote, useCompetitors } from "@/components/workspace/competitors-panel";
import { AuditSkeleton } from "@/components/workspace/competitors-skeletons";
import { LoadFailed } from "@/components/workspace/content-panels";

const LIST = { href: "/competitors", label: "Competitors" };
const VIEWS = [{ value: "overview", label: "Overview" }, { value: "catalogue", label: "Catalogue" }] as const;
type PageView = (typeof VIEWS)[number]["value"];
const useView = (): PageView => (useSearchParams().get("view") === "catalogue" ? "catalogue" : "overview");

/** Native history (Next syncs useSearchParams from it): the other view shows at once and Back returns. The table's own place goes with its view. */
const showView = (v: PageView) => window.history.pushState(null, "", v === "catalogue" ? "?view=catalogue" : window.location.pathname);
const ViewSwitch = ({ view }: { view: PageView }) => <SegmentedRadios label="View" name="competitor-view" value={view} onChange={showView} options={VIEWS} />;

const HeadLoading = () => (
  <LoadingArea label="Loading the competitor" className="flex flex-wrap items-end justify-between gap-4">
    <div className="flex flex-col gap-2"><Line w="w-24" /><Line w="w-48" h="h-8" /><Line w="w-64" /></div>
    <Control className="h-8 w-44" w="w-32" />
  </LoadingArea>
);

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
        <PageHeader title={LIST.label} crumbs={[LIST]} />
        {data ? (
          <EmptyState icon={SearchX} title="Competitor not found" description="This business doesn’t track it, or not any more." />
        ) : (
          <LoadFailed what="this competitor" onRetry={() => void reload()} className="py-6" />
        )}
      </div>
    );

  return (
    <div className="flex w-full flex-col gap-5">
      {c ? (
        <PageHeader
          show
          title={c.name}
          crumbs={[LIST, { label: c.name }]}
          actions={c.audit && data?.credits && canRun ? <FreshAudit base={base} c={c} credits={data.credits} onDone={reload} /> : null}
        >
          <SiteLine domain={c.domain} url={`https://${c.domain}`} checked={c.audit?.createdAt ?? null} times={times} />
          {c.audit?.stale && <StaleNote />}
        </PageHeader>
      ) : (
        <HeadLoading />
      )}
      <ViewSwitch view={view} />
      {view === "catalogue" ? (
        <CompetitorCatalogue base={`${base}/competitors/${encodeURIComponent(id)}`} site={c?.domain ?? "their website"} />
      ) : (
        <Card>
          <CompetitorView base={base} canRun={canRun} id={id} full />
        </Card>
      )}
    </div>
  );
}

/** Its loading state, in the view the link opens. The viewer's permissions aren't known yet and are taken as yes. */
export function CompetitorPageLoading() {
  const view = useView();
  return (
    <div className="flex w-full flex-col gap-5">
      <HeadLoading />
      <ViewSwitch view={view} />
      {view === "catalogue" ? <PageSection {...CATALOGUE}><CatalogueSkeleton canEdit={false} theirs /></PageSection> : <Card><AuditSkeleton canRun full /></Card>}
    </div>
  );
}

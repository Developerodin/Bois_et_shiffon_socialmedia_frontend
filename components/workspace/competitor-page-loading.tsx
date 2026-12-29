"use client";

import { useSearchParams } from "next/navigation";
import { CATALOGUE, CatalogueSkeleton } from "@/components/products/products-skeletons";
import { Control, Line } from "@/components/settings/settings-skeletons";
import { Card } from "@/components/ui/card";
import { PageSection } from "@/components/ui/page-section";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { LoadingArea } from "@/components/ui/skeleton";
import { AuditSkeleton } from "@/components/workspace/competitors-skeletons";

// Light on purpose: the shell's loading.tsx imports it on every page, so it must not import the competitor page itself.

const VIEWS = [{ value: "overview", label: "Overview" }, { value: "catalogue", label: "Catalogue" }] as const;
type PageView = (typeof VIEWS)[number]["value"];
export const useView = (): PageView => (useSearchParams().get("view") === "catalogue" ? "catalogue" : "overview");

/** Native history (Next syncs useSearchParams from it): the other view shows at once and Back returns. The table's own place goes with its view. */
const showView = (v: PageView) => window.history.pushState(null, "", v === "catalogue" ? "?view=catalogue" : window.location.pathname);
export const ViewSwitch = ({ view }: { view: PageView }) => <SegmentedRadios label="View" name="competitor-view" value={view} onChange={showView} options={VIEWS} />;

export const HeadLoading = () => (
  <LoadingArea label="Loading the competitor" className="flex flex-wrap items-end justify-between gap-4">
    <div className="flex flex-col gap-2"><Line w="w-24" /><Line w="w-48" h="h-8" /><Line w="w-64" /></div>
    <Control className="h-8 w-44" w="w-32" />
  </LoadingArea>
);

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

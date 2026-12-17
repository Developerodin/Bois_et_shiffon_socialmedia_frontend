"use client";

import { useMemo, useState } from "react";
import { PHOTO_GRID } from "@/components/library/library-skeleton";
import { PageSection } from "@/components/ui/page-section";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { useReveal } from "@/components/ui/skeleton";
import { LoadError } from "@/components/settings/shared";
import { useShootPrices } from "@/components/shell/use-plan-credits";
import { sharedAt } from "@/components/workspace/use-job";
import { stale } from "@/lib/signed-links";
import { brandBase } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import { shootsUrl } from "./api";
import { PastShootsLoading } from "./photoshoot-skeletons";
import { countByKind, type ShootKind } from "./shoot";
import { ShootCard } from "./shoot-card";
import { useShoots } from "./use-shoots";

type Filter = "all" | ShootKind;

/** The brand's photoshoots, newest first, filtered by kind; each card opens its shoot. `trackedId`: see useShoots. */
export function PastShoots({ workspaceId, brandId, trackedId }: { workspaceId: string; brandId: string; trackedId: string | null }) {
  const { data, failed, reload } = useShoots(workspaceId, brandId, trackedId);
  const { unlimited } = useShootPrices(workspaceId);
  const [filter, setFilter] = useState<Filter>("all");
  const counts = useMemo(() => countByKind(data ?? []), [data]);
  const shown = useMemo(() => (data ?? []).filter((s) => filter === "all" || s.kind === filter), [data, filter]);
  // Links cached over 50 minutes ago may have expired: show nothing until the read that replaces them lands.
  const ready = data !== null && !failed && !stale(sharedAt(shootsUrl(workspaceId, brandId)));
  const reveal = useReveal(!ready);

  const filterSwitch = ready ? (
    <SegmentedRadios
      label="Filter photoshoots"
      name="past-filter"
      value={filter}
      onChange={setFilter}
      options={[
        { value: "all", label: "All", count: counts.all },
        { value: "product", label: "Product", count: counts.product },
        { value: "fashion", label: "Fashion", count: counts.fashion },
      ]}
    />
  ) : null;

  if (!ready && !failed) return <PastShootsLoading />;
  if (!ready || shown.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <PageSection id="past" title="Past photoshoots" description={ready ? "No photoshoots yet." : undefined} actions={filterSwitch} />
        {failed ? <LoadError message="Couldn't load your photoshoots." onRetry={() => void reload()} /> : null}
      </div>
    );
  }

  return (
    <PageSection id="past" title="Past photoshoots" actions={filterSwitch}>
      <ul aria-label="Photoshoots" className={cn(PHOTO_GRID, reveal)}>
        {shown.map((s) => (
          <li key={s.id}>
            <ShootCard base={brandBase(workspaceId, brandId)} shoot={s} unlimited={unlimited} />
          </li>
        ))}
      </ul>
    </PageSection>
  );
}

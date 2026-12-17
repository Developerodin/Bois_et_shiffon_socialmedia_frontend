"use client";

import { useEffect } from "react";
import { CompetitorFrame, NameBars, NAMES } from "@/components/context/context-skeleton";
import { brandBase } from "@/components/languages/languages";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingArea, useReveal } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import type { CompetitorsListDto } from "@/shared";

const SHOWN = 5;
const pickCompetitors = (d: unknown) => (d as CompetitorsListDto).competitors;

/**
 * The tracked competitors by name, read-only; they are managed on /competitors. Mount it only for someone who may see
 * them (ContextBoard checks): it reads the list once, when it is mounted. `off` stops the job's polling; the names
 * rarely change while someone reads a document.
 */
export function CompetitorBlock({ workspaceId, brandId }: { workspaceId: string; brandId: string }) {
  const { data, failed, reload } = useJob(`${brandBase(workspaceId, brandId)}/competitors`, {
    pick: pickCompetitors,
    intervals: JOB_INTERVALS.competitorsIdle,
    off: true,
  });
  useEffect(() => void reload(), [reload]);
  const reveal = useReveal(!data);
  const more = (data?.length ?? 0) - SHOWN;
  return (
    <CompetitorFrame>
      {data ? (
        data.length ? (
          <ul className={cn(NAMES, reveal)}>
            {data.slice(0, SHOWN).map((c) => (
              <li key={c.id} className="max-w-full truncate">{c.name}</li>
            ))}
            {more > 0 ? <li className="text-muted-foreground">and {more} more</li> : null}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No competitors tracked yet.</p>
        )
      ) : failed ? (
        <LoadFailed what="competitors" onRetry={() => void reload()} />
      ) : (
        <LoadingArea label="Loading competitors" className={NAMES}><NameBars /></LoadingArea>
      )}
    </CompetitorFrame>
  );
}

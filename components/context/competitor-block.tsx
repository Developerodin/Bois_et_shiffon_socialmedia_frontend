"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { brandBase } from "@/components/languages/languages";
import { LoadFailed } from "@/components/ui/load-failed";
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
  const more = (data?.length ?? 0) - SHOWN;
  return (
    <section aria-labelledby="context-competitors-h" className="flex flex-col gap-3 border-t border-border pt-5">
      <h3 id="context-competitors-h" className="text-section">Competitor research</h3>
      {data ? (
        data.length ? (
          // Side by side while the card is stacked over the document, so the block stays short; one per line beside it.
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm @2xl:flex-col">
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
        <p className="text-sm text-muted-foreground">Loading competitors…</p>
      )}
      <Link
        href="/competitors"
        className="inline-flex w-fit items-center gap-2 rounded py-1 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        Manage competitors <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}

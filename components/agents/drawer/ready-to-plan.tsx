"use client";

import { useCallback } from "react";
import { usePlanPost } from "@/components/agents/drawer/plan-post-dialog";
import { DrawerSection } from "@/components/agents/drawer/shared";
import { ListSkeleton } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import { Button } from "@/components/ui/button";
import { LoadFailed } from "@/components/ui/load-failed";
import type { Opportunity } from "@/components/workspace/content-panels";
import { useIdeasPages } from "@/components/workspace/use-ideas-pages";
import { JOB_INTERVALS } from "@/components/workspace/use-job";
import type { IdeasFilter } from "@/lib/ideas-filter";
import { CHANNEL_LABEL, channelIcon } from "@/lib/post-labels";
import { cn } from "@/lib/utils";

const SHORTLISTED: IdeasFilter = { status: "shortlisted", platforms: [] };
const HEADING = "ready-to-plan-h";

type Props = { base: string; perms: readonly string[]; onOpenPost: (id: string) => void };

/**
 * "Ready to plan (n)", first in the Planner's panel: the shortlisted ideas, each with Scout's channels and "Plan post".
 * `n` is the server's count of those no workflow holds (what the Planner's card shows) until every idea is loaded,
 * then the rows' own, and is left out until it is read. An idea a workflow holds is listed without a button. Flag `scout-ideas`.
 */
export function ReadyToPlan(props: Props) {
  return useFeatureOn("scout-ideas") ? <ReadyList {...props} /> : null;
}

/** A shortlisted idea's row: Scout's channels and Plan post, or that a workflow holds it. */
export function ReadyIdea({ idea: o, plan, variant, className }: { idea: Opportunity; plan: ((id: string) => void) | undefined; variant?: "outline"; className?: string }) {
  return (
    <li className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2", className)}>
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
        <p className="break-words text-sm font-medium">{o.title}</p>
        {o.channels.length > 0 && (
          <ul aria-label="Scout suggests" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {o.channels.map((c) => {
              const Mark = channelIcon(c);
              return (
                <li key={c} className="inline-flex items-center gap-1">
                  <span aria-hidden className="shrink-0"><Mark className="size-3.5" /></span>
                  {CHANNEL_LABEL[c] ?? c}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {o.inWorkflow ? (
        <span className="shrink-0 text-xs text-muted-foreground">Waiting in a workflow</span>
      ) : plan ? (
        <Button size="sm" variant={variant} aria-label={`Plan post: ${o.title}`} className="pointer-coarse:min-h-11" onClick={() => plan(o.id)}>Plan post</Button>
      ) : null}
    </li>
  );
}

function ReadyList({ base, perms, onOpenPost }: Props) {
  const ideas = useIdeasPages<Opportunity>(base, SHORTLISTED, perms.includes("agents.read"), JOB_INTERVALS.agentWatch);
  const { hide, refresh, items } = ideas;
  const onPlanned = useCallback((id: string) => {
    hide([id]);
    void refresh();
  }, [hide, refresh]);
  const { plan, dialog } = usePlanPost({ base, perms, onOpenPost, onPlanned, onMoved: refresh, focusId: HEADING });
  // Every idea loaded: counted from the rows, so the heading and the list can't disagree between two reads.
  const rows = items && !ideas.hasMore ? items : null;
  const free = rows ? rows.filter((o) => !o.inWorkflow).length : ideas.facets ? Math.max(0, ideas.facets.shortlistedFree - ideas.hiddenCount) : null;
  const held = rows ? rows.filter((o) => o.inWorkflow).length : ideas.facets ? ideas.facets.shortlisted - ideas.facets.shortlistedFree : 0;
  return (
    <DrawerSection
      id={HEADING}
      title={`Ready to plan${free === null ? "" : ` (${free})`}`}
      scope={`Your shortlisted ideas.${held > 0 ? ` ${held} more ${held === 1 ? "is" : "are"} waiting in a workflow.` : ""}`}
    >
      {!items ? (
        ideas.failed ? <LoadFailed what="the shortlisted ideas" onRetry={() => void ideas.reload()} /> : <ListSkeleton label="Loading the shortlisted ideas" rows={2} />
      ) : (
        <>
          {ideas.failed && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh. Showing the last update.</p>}
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is shortlisted. Shortlist an idea in Scout and it waits here.</p>
          ) : (
            <ul aria-labelledby={HEADING} className="divide-y divide-border rounded-card border border-card-line bg-card">
              {items.map((o) => <ReadyIdea key={o.id} idea={o} plan={plan} className="px-4 py-3" />)}
            </ul>
          )}
          {ideas.hasMore && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => void ideas.loadMore()} disabled={ideas.more === "loading"}>{ideas.more === "loading" ? "Loading…" : "Load more ideas"}</Button>
              {ideas.more === "failed" && <span role="alert" className="text-xs text-destructive">Couldn&rsquo;t load more. Try again.</span>}
            </div>
          )}
        </>
      )}
      {dialog}
    </DrawerSection>
  );
}

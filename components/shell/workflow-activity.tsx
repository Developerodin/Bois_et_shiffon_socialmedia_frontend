"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Workflow } from "lucide-react";
import { guardedNavigate } from "@/components/context/unsaved";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { SHELL_STROKE, tool } from "@/components/shell/icon";
import { UntilHydrated } from "@/components/shell/until-hydrated";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { WorkflowListRow } from "@/components/workflow/api";
import { useJob } from "@/components/workspace/use-job";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { pastWorkflowRow } from "@/lib/workflow";
import { activityIntervals, activityState, indicatorLabel, rowStage, splitActivity, workflowHref } from "@/lib/workflow-activity";
import { navigate, samePage } from "@/lib/workspace-view";

// Module-level: useJob restarts its polling when it changes.
const pickList = (d: { workflows: WorkflowListRow[] }) => d.workflows;
const GONE = [403, 404] as const;

/**
 * The top bar's workflow activity (brand picked, agents.read): shown while a workflow runs or waits for approval, with
 * a panel of the active ones first, then recent ones. A view of the content-workflows list only (the same URL the
 * workflow card reads, on the shared cache: one request). Polls every 5 s while an agent works, else every minute.
 * Each row: the agent at work and "Stage n of m" (rowStage, from the list's stages; the status label from a server that
 * sends none), "created" as its time, and the scope line for products and destinations. `canRun`: holds agents.run;
 * without it a workflow at a review isn't counted and its row says who it waits for.
 */
export function WorkflowActivity({ base, canRun }: { base: string; canRun: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const url = `${base}/content-workflows`;
  const [intervals, setIntervals] = useState(() => activityIntervals(null));
  const rows = useJob(url, { pick: pickList as (d: never) => WorkflowListRow[], intervals, stopOn: GONE }).data;
  const { fmt } = useBrandTimes(base);
  const next = activityIntervals(rows);
  if (next !== intervals) setIntervals(next);
  const label = rows ? indicatorLabel(rows, canRun) : null;
  if (!rows || !label) return null;
  const { active, recent } = splitActivity(rows);

  const open = (id: string) => {
    const href = workflowHref(pathname, id);
    const go = () => navigate(router, href, pathname);
    if (samePage(href, pathname)) go();
    else guardedNavigate(go);
  };

  const item = (w: WorkflowListRow) => {
    const row = pastWorkflowRow(w, canRun);
    const stage = rowStage(w);
    return (
      <DropdownMenuItem key={w.id} onSelect={() => open(w.id)} className="flex flex-col items-start gap-0.5 py-2">
        <span className="text-sm font-medium">
          {row.source} · {fmt(w.createdAt, "date")}
        </span>
        <span className="line-clamp-2 text-xs text-muted-foreground">{row.scope}</span>
        <span className="text-xs text-muted-foreground">{stage ?? row.status}</span>
        {/* Each part stays on one line; on a phone the row wraps between them, never inside one. */}
        <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className={cn("whitespace-nowrap rounded-badge px-2 py-0.5", w.status === "FAILED" ? "bg-destructive/10 text-destructive" : "bg-muted")}>{activityState(w.status, canRun)}</span>
          <span className="whitespace-nowrap text-muted-foreground">Started {timeAgo(w.createdAt)}</span>
          <span className="ml-auto whitespace-nowrap text-primary-strong">View workflow →</span>
        </span>
      </DropdownMenuItem>
    );
  };

  const trigger = (
        <button type="button" aria-haspopup="menu" aria-label={label.stage ? `${label.text}: ${label.stage}` : label.text} className={cn(tool, "relative max-w-[22rem] px-2.5 max-sm:justify-center")}>
          <span className="relative flex size-5 items-center justify-center">
            <Workflow className="size-5" strokeWidth={SHELL_STROKE} aria-hidden="true" />
            {label.animate && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none max-sm:hidden" />}
          </span>
          {/* Phones: the icon with the count as a badge, as the bell's (the row's budget, see TopBar): filled while one
              runs, outlined while they only wait for approval. Wider: the words and, from 1280 px, the stage. */}
          <span aria-hidden="true" className={cn("absolute -right-0.5 -top-0.5 min-w-5 rounded-full border px-1 text-center text-xs font-semibold leading-[18px] sm:hidden", label.animate ? "border-primary bg-primary text-primary-foreground" : "border-primary bg-background text-primary-strong")}>{label.short}</span>
          <span aria-hidden="true" className="max-sm:hidden truncate">{label.text}</span>
          {label.stage && <span aria-hidden="true" className="truncate font-normal text-muted-foreground max-xl:hidden">· {label.stage}</span>}
        </button>
  );

  return (
    // A plain button until hydrated, so the server never renders Radix's useId ids (UntilHydrated).
    <UntilHydrated fallback={trigger}>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={16} className="w-[min(24rem,calc(100vw-2rem))]">
        <DropdownMenuLabel>Active workflows</DropdownMenuLabel>
        <div className="max-h-[60vh] overflow-y-auto">
          {active.map(item)}
          {recent.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Recent</DropdownMenuLabel>
              {recent.slice(0, 5).map(item)}
            </>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
    </UntilHydrated>
  );
}

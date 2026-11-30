"use client";

import type { ReactNode } from "react";
import { Check, CircleMinus, CirclePause, CircleX, LoaderCircle, Sparkles, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { productsSummary } from "@/lib/workflow";
import { destinationChips, STAGE_DISPLAY_LABEL, STAGE_NAME, stageTimeline, statusMessage, workflowProgress, type StageDisplay } from "@/lib/workflow-progress";
import type { WorkflowView } from "@/shared";

/** Each stage state's marker: a small icon in a circle. Colour only for attention (amber) and failure (red). */
function Marker({ display }: { display: StageDisplay }) {
  const ring = "flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-300 motion-reduce:transition-none";
  switch (display) {
    case "running":
      return (
        <span className={cn(ring, "border-primary bg-card")}>
          <LoaderCircle aria-hidden className="size-3.5 animate-spin text-primary [animation-duration:1.4s] motion-reduce:animate-none" />
        </span>
      );
    case "done":
      return (
        <span className={cn(ring, "border-primary bg-primary text-primary-foreground")}>
          <Check aria-hidden strokeWidth={3} className="check-in size-3.5" />
        </span>
      );
    case "waiting":
      return (
        <span className={cn(ring, "border-primary bg-card text-primary")}>
          <CirclePause aria-hidden className="size-3.5" />
        </span>
      );
    case "attention":
      return (
        <span className={cn(ring, "border-warning/50 bg-warning/10 text-warning-ink")}>
          <TriangleAlert aria-hidden className="size-3.5" />
        </span>
      );
    case "failed":
      return (
        <span className={cn(ring, "border-destructive/50 bg-destructive/10 text-destructive")}>
          <CircleX aria-hidden className="size-3.5" />
        </span>
      );
    case "skipped":
      return (
        <span className={cn(ring, "border-dashed border-border text-muted-foreground")}>
          <CircleMinus aria-hidden className="size-3.5" />
        </span>
      );
    default:
      return <span className={cn(ring, "border-border bg-card")} />;
  }
}

const LABEL_TONE: Partial<Record<StageDisplay, string>> = { attention: "text-warning-ink", failed: "text-destructive", running: "text-foreground", waiting: "text-foreground" };

/** The five stages in a row (a column on a phone), each with its state in words; the current one gently highlighted. */
function Timeline({ w, current }: { w: WorkflowView; current: string | null }) {
  return (
    <ol aria-label="Stages" className="grid grid-cols-1 gap-1 sm:grid-cols-5 sm:gap-2">
      {stageTimeline(w).map(({ stage, display }) => {
        const on = stage === current;
        return (
          <li
            key={stage}
            aria-current={on ? "step" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors duration-300 motion-reduce:transition-none sm:flex-col sm:items-start sm:gap-2",
              on ? "border-border bg-muted/60" : "border-transparent",
              display === "skipped" && "opacity-60",
            )}
          >
            {/* Keyed by state: a stage turning done mounts its check, which settles in once. */}
            <Marker key={display} display={display} />
            <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0.5">
              <span className="truncate text-sm font-medium">{STAGE_NAME[stage]}</span>
              <span className={cn("text-xs text-muted-foreground", LABEL_TONE[display])}>{STAGE_DISPLAY_LABEL[display]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The workflow's progress, from its live view only: the agent at work (breathing sparkles while a stage works), the
 * current stage and what it does, the stages done as a bar (never full before DONE), the posts it worked through when
 * there is a count, the products and destinations, and the five stages. Under reduced motion nothing moves; every
 * state is still in words.
 */
export function WorkflowProgressView({ w, accounts, feed }: { w: WorkflowView; accounts: ReadonlyMap<string, string>; /** Under the headline: the activity feed. */ feed?: ReactNode }) {
  const p = workflowProgress(w);
  const message = statusMessage(w);
  const line = stageTimeline(w);
  const at = p.current ? line.find((s) => s.stage === p.current)?.display : undefined;
  const working = at === "running";
  const bar = w.status === "FAILED" ? "bg-destructive" : w.status === "NEEDS_ATTENTION" ? "bg-warning" : w.status === "DONE" ? "bg-success" : "bg-primary";
  const chips = destinationChips(w.input.targets, accounts);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-4">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-muted/50">
            <Sparkles className={cn("size-5 text-primary", working && "breathe")} />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-xs text-muted-foreground">
              {p.current && p.step ? `Stage ${p.step} of ${p.steps} · ${STAGE_NAME[p.current]}` : w.status === "DONE" ? `All ${p.steps} stages done` : `${p.done} of ${p.steps} stages done`}
            </p>
            <p role="status" className="text-base font-medium text-pretty">{message.title}</p>
            {message.detail && <p className="text-sm text-muted-foreground text-pretty">{message.detail}</p>}
            {/* activity feed */}
            {feed}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <div
            role="progressbar"
            aria-label="Stages done"
            aria-valuemin={0}
            aria-valuemax={p.steps}
            aria-valuenow={p.done}
            aria-valuetext={`${p.done} of ${p.steps} stages done`}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className={cn("h-full rounded-full transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none", bar)} style={{ width: `${Math.round(p.fraction * 100)}%` }} />
          </div>
          <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
            <span>{p.done} of {p.steps} stages done</span>
            {p.tasks && <span className="tabular-nums">{p.tasks.done} of {p.tasks.total} {p.tasks.label}</span>}
          </p>
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2 border-t border-border pt-3 text-sm">
          <dt className="text-xs text-muted-foreground">Products</dt>
          <dd>{productsSummary(w.input)}</dd>
          <dt className="text-xs text-muted-foreground">Destinations</dt>
          <dd>
            <ul className="flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <li key={c.key} className="max-w-full truncate rounded-full border border-border bg-card px-2.5 py-0.5 text-xs">
                  {c.network}
                  {c.account && <span className="text-muted-foreground"> · {c.account}</span>}
                </li>
              ))}
            </ul>
          </dd>
        </dl>
      </div>
      <Timeline w={w} current={p.current} />
    </div>
  );
}

/** While the workflow loads: an indeterminate bar, no number. */
export function WorkflowProgressLoading() {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border p-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
        Loading the workflow…
      </p>
      <div role="progressbar" aria-label="Loading the workflow" className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full w-1/3 animate-pulse rounded-full bg-muted-foreground/30 motion-reduce:animate-none" />
      </div>
    </div>
  );
}

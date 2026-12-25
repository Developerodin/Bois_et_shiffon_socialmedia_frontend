"use client";

import { useState, type ReactNode } from "react";
import { CircleMinus, CirclePause, CircleX, LoaderCircle, TriangleAlert } from "lucide-react";
import { AgentCore } from "@/components/workflow/agent-core";
import { agentCore } from "@/lib/agent-core";
import { cn } from "@/lib/utils";
import { isWorking, productsSummary } from "@/lib/workflow";
import { connectors, isMoving, transitions, type Line, type Transitions } from "@/lib/workflow-motion";
import { destinationChips, STAGE_DISPLAY_LABEL, STAGE_NAME, stageTimeline, statusMessage, workflowProgress, type StageDisplay } from "@/lib/workflow-progress";
import type { WorkflowStage, WorkflowView } from "@/shared";

/** Each stage state's marker: a small icon in a circle. Colour only for waiting and attention (amber) and failure (red).
 * Running: an arc turns around the ring while `moving`. Done: a check, drawn in once when `fresh` (it just turned done). */
function Marker({ display, moving, fresh }: { display: StageDisplay; moving: boolean; fresh: boolean }) {
  const ring = "relative flex size-6 shrink-0 items-center justify-center rounded-full border";
  switch (display) {
    case "running":
      return (
        <span className={cn(ring, "border-border bg-card text-primary", fresh && "wf-pipe-pop")}>
          <svg aria-hidden viewBox="0 0 24 24" className={cn("absolute -inset-px size-6", moving && "wf-pipe-spin")}>
            <circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="17 52" />
          </svg>
          <span className="size-1.5 rounded-full bg-primary" />
        </span>
      );
    case "done":
      return (
        <span className={cn(ring, "border-primary bg-primary text-primary-foreground", fresh && "wf-pipe-lift")}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-3.5">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className={cn("wf-pipe-check", fresh && "wf-pipe-draw")} />
          </svg>
        </span>
      );
    case "waiting":
      return (
        <span className={cn(ring, "border-warning bg-warning/10 text-warning-ink")}>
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

const LABEL_TONE: Partial<Record<StageDisplay, string>> = { attention: "text-warning-ink", failed: "text-destructive", running: "text-foreground", waiting: "text-warning-ink" };

/**
 * The timeline's last change, kept across polls: which stages just finished, started, went waiting or stopped. Worked
 * out only when the timeline changes (React's "state from the previous render"), so a re-render with the same data
 * keeps a one-shot animation running instead of cutting it, and opening the dialog replays nothing.
 */
function useLineChanges(line: Line): Transitions {
  const key = line.map((s) => s.display).join();
  const [last, setLast] = useState(() => ({ key, line, changes: transitions(null, line) }));
  if (last.key !== key) {
    const next = { key, line, changes: transitions(last.line, line) };
    setLast(next);
    return next.changes;
  }
  return last.changes;
}

/**
 * The headline and the one it replaced, kept across polls (React's "state from the previous render", as
 * useLineChanges): `prev` is set only when the text changes, so opening the dialog plays nothing; `done` drops it once
 * its fade-out ends. Under reduced motion there is no fade (and no animationend to drop it), so `prev` is never kept.
 */
function useHeadline(text: string) {
  const [s, setS] = useState<{ text: string; prev: string | null }>({ text, prev: null });
  const done = () => setS((x) => (x.prev === null ? x : { ...x, prev: null }));
  if (s.text !== text) {
    // Changes come from polls, so only in the browser; the guard keeps a server render safe.
    const still = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = { text, prev: still ? null : s.text };
    setS(next);
    return { ...next, done };
  }
  return { ...s, done };
}

/**
 * The five stages in a row (a column on a phone), each with its state in words, joined by connectors that fill as the
 * run moves past. While a stage runs a small light travels along the connector into it. Motion only while `moving`;
 * one-shot changes (a check drawn, a label crossfading) only when the data changed.
 */
function Timeline({ line, current, moving, canRun }: { line: Line; current: string | null; moving: boolean; canRun: boolean }) {
  const changes = useLineChanges(line);
  const links = connectors(line);
  const changed = (s: WorkflowStage) => changes.finished.includes(s) || changes.started.includes(s) || changes.waiting.includes(s) || changes.stopped.includes(s);
  return (
    <ol aria-label="Stages" className="grid grid-cols-1 gap-1 sm:grid-cols-5 sm:gap-2">
      {line.map(({ stage, display }, i) => {
        const on = stage === current;
        const out = links[i];
        return (
          <li
            key={stage}
            aria-current={on ? "step" : undefined}
            className={cn(
              "relative isolate flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors duration-300 motion-reduce:transition-none sm:flex-col sm:items-start sm:gap-2",
              on ? "border-border" : "border-transparent",
              display === "skipped" && "opacity-60",
            )}
          >
            {/* The current stage's emphasis fades in and out (opacity only). */}
            <span aria-hidden className={cn("wf-pipe-emph absolute inset-0 -z-10 rounded-lg bg-muted/60", on && "wf-pipe-on")} />
            {out && (
              <span aria-hidden className="wf-pipe-link">
                <span className={cn("wf-pipe-fill", out.filled && "wf-pipe-filled")} />
                {moving && out.flowing && (
                  <span className="wf-pipe-flow">
                    <span className="wf-pipe-dot" />
                  </span>
                )}
              </span>
            )}
            {/* Keyed by state: a stage changing state mounts its new marker, whose one-shot plays only if it's fresh. */}
            <Marker key={display} display={display} moving={moving} fresh={changed(stage)} />
            <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0.5">
              <span className="truncate text-sm font-medium">{STAGE_NAME[stage]}</span>
              <span key={display} className={cn("text-xs text-muted-foreground", LABEL_TONE[display], changed(stage) && "wf-pipe-fade")}>
                {display === "waiting" && !canRun ? "Waiting" : STAGE_DISPLAY_LABEL[display]}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The workflow's progress, from its live view only: the agent at work (AgentCore: alive while a stage runs), the
 * current stage and what it does, the stages done as a bar (never full before DONE), the posts it worked through when
 * there is a count, the products and destinations, and the five stages. Under reduced motion nothing moves; every
 * state is still in words. `feed`: the live activity feed, shown under the headline and its line.
 * `canRun`: holds agents.run; without it a review reads as waiting for somebody else.
 */
export function WorkflowProgressView({ w, accounts, feed, canRun }: { w: WorkflowView; canRun: boolean; accounts: ReadonlyMap<string, string>; feed?: ReactNode }) {
  const p = workflowProgress(w);
  const message = statusMessage(w, canRun);
  const line = stageTimeline(w);
  const at = p.current ? line.find((s) => s.stage === p.current)?.display : undefined;
  const working = at === "running";
  // Anything loops only while a stage runs; at a gate, done, failed or cancelled the pipeline is still.
  const moving = isWorking(w.status) && isMoving(line);
  const bar = w.status === "FAILED" ? "bg-destructive" : w.status === "NEEDS_ATTENTION" ? "bg-warning" : w.status === "DONE" ? "bg-success" : "bg-primary";
  const chips = destinationChips(w.input.targets, accounts);
  const head = useHeadline(message.title);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-4">
        <div className="flex min-w-0 items-start gap-3">
          <AgentCore {...agentCore(w)} />
          <div className="flex min-w-0 flex-col gap-0.5 self-center">
            <p className="text-xs text-muted-foreground">
              {p.current && p.step ? `Stage ${p.step} of ${p.steps} · ${STAGE_NAME[p.current]}` : w.status === "DONE" ? `All ${p.steps} stages done` : `${p.done} of ${p.steps} stages done`}
            </p>
            {/* A new headline crossfades with the old: the old fades out on top (aria-hidden, out of the flow, so the
                layout follows the new one) while the new fades in. The live region stays mounted; only its text changes. */}
            <div className="relative min-w-0">
              {head.prev !== null && (
                <p key={head.prev} aria-hidden onAnimationEnd={head.done} className="wf-head-out pointer-events-none absolute inset-x-0 top-0 text-base font-medium text-pretty">
                  {head.prev}
                </p>
              )}
              <p role="status" className="text-base font-medium text-pretty">
                <span key={message.title} className={cn("block", head.prev !== null && "wf-pipe-fade")}>{message.title}</span>
              </p>
            </div>
            {/* Announced too: from one review to the next the headline can stay the same, and no toast says the step ended. */}
            {message.detail && <p role="status" className="text-sm text-muted-foreground text-pretty">{message.detail}</p>}
          </div>
        </div>
        {/* activity feed */}
        {feed}
        <div className="flex flex-col gap-1.5">
          <div
            role="progressbar"
            aria-label="Stages done"
            aria-valuemin={0}
            aria-valuemax={p.steps}
            aria-valuenow={p.done}
            aria-valuetext={`${p.done} of ${p.steps} stages done`}
            className="relative h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className={cn("h-full rounded-full transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none", bar)} style={{ width: `${Math.round(p.fraction * 100)}%` }} />
            {/* The current stage's segment, after the stages done: a soft light passes through it while the stage runs.
                No number: it says "working", not how far. */}
            {moving && working && p.done < p.steps && (
              <span aria-hidden className="wf-pipe-segment" style={{ left: `${(p.done / p.steps) * 100}%`, width: `${100 / p.steps}%` }}>
                <span className="wf-pipe-shimmer" />
              </span>
            )}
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
                <li key={c.key} className="max-w-full truncate rounded-badge border border-border bg-card px-2.5 py-0.5 text-xs">
                  {c.network}
                  {c.account && <span className="text-muted-foreground"> · {c.account}</span>}
                </li>
              ))}
            </ul>
          </dd>
        </dl>
      </div>
      <Timeline line={line} current={p.current} moving={moving} canRun={canRun} />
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

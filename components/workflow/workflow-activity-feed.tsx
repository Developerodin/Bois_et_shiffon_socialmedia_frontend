"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AgentEvent } from "@/components/agents/api";
import { request } from "@/components/settings/api";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/time";
import { isWorking } from "@/lib/workflow";
import { mergeFeedLines, runningStage, type FeedLine } from "@/lib/workflow-events";
import type { WorkflowView } from "@/shared";

/** Older lines step back: the newest reads in full, the two before it dimmer. */
const TONE = ["opacity-50", "opacity-70", "opacity-100"];

/**
 * In its own row under the headline: the running stage's latest real events (feedLines: at most three, known messages
 * only), each with how long ago, and a link to the run's full log. Nothing at all when no stage runs or its run logged
 * nothing the feed knows: never placeholder progress.
 * Data: the Agent Log's own endpoint (GET .../agent-events?runId=&agentKey=, agents.read, brand-scoped), read again
 * each time the dialog's workflow poll brings a new view (`w` changes every poll, every 6 s while it works): no timer
 * of its own. Cost: one more request per poll; the first read of a run returns its newest 200 events, later reads
 * pass the newest id seen as ?after= and return only newer events (usually none), merged by mergeFeedLines.
 * A failed read keeps the lines already shown (no flicker); a new run clears them, and its first read has no cursor.
 * Motion: each line is keyed by its event id, so a re-poll mounts only the new ones, which fade in and rise (.feed-in);
 * the lines there when the run is first read appear still. Reduced motion: no movement.
 */
export function WorkflowActivityFeed({ base, w }: { base: string; w: WorkflowView }) {
  const at = runningStage(w);
  const working = isWorking(w.status);
  const [state, setState] = useState<{ runId: string; stage: string; lines: FeedLine[]; still: ReadonlySet<string>; after: string | null } | null>(null);
  // Stopped (gate, done, failed, cancelled): the feed clears, so a later run never shows this one's lines.
  if (!working && state) setState(null);

  useEffect(() => {
    if (!at) return;
    const ctrl = new AbortController();
    const q = new URLSearchParams({ runId: at.runId, agentKey: at.stage });
    // The newest event id this run's reads have seen (any event, known or not): later reads ask only for newer ones.
    const after = state?.runId === at.runId ? state.after : null;
    if (after !== null) q.set("after", after);
    request<{ events: AgentEvent[] }>(`${base}/agent-events?${q.toString()}`, { signal: ctrl.signal }).then(
      (d) => {
        if (ctrl.signal.aborted) return;
        const events = d.events ?? [];
        const newest = events.reduce<string | null>((m, e) => (m === null || Number(e.id) > Number(m) ? e.id : m), null);
        setState((s) => {
          if (s?.runId === at.runId) {
            const kept = s.after;
            return { ...s, lines: mergeFeedLines(s.lines, events), after: newest !== null && (kept === null || Number(newest) > Number(kept)) ? newest : kept };
          }
          const lines = mergeFeedLines([], events);
          return { runId: at.runId, stage: at.stage, lines, still: new Set(lines.map((l) => l.id)), after: newest };
        });
      },
      () => undefined,
    );
    return () => ctrl.abort();
    // `w`: every poll brings a new view, which is the cue to read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, w, at?.runId, at?.stage]);

  if (!working) return null;
  // Between runs, or until a new run's first read arrives, the last lines stay, dimmed; the row keeps its height
  // (three lines and the link) while the workflow works, so the bar and the stages below never jump.
  const stale = !state || state.runId !== at?.runId;
  const lines = state?.lines ?? [];
  const still = state?.still ?? new Set<string>();
  return (
    <div className={cn("flex min-h-[4.75rem] min-w-0 flex-col gap-1 transition-opacity duration-200 motion-reduce:transition-none", stale && "opacity-50")}>
      <ol aria-label="Latest activity" className="flex min-w-0 flex-col gap-0.5">
        {lines.map((l, i) => (
          <li
            key={l.id}
            className={cn(
              "flex min-w-0 items-baseline gap-2 text-xs transition-opacity duration-300 motion-reduce:transition-none",
              TONE[i + TONE.length - lines.length],
              !still.has(l.id) && "feed-in",
            )}
          >
            <span aria-hidden className="size-1 shrink-0 translate-y-[-1px] rounded-full bg-primary/70" />
            <span className="min-w-0 flex-1 truncate text-foreground">{l.text}</span>
            <time dateTime={l.at} className="shrink-0 tabular-nums text-muted-foreground">{timeAgo(l.at)}</time>
          </li>
        ))}
      </ol>
      {state && lines.length > 0 && <Link
        href={`/?agent=${encodeURIComponent(state.stage)}&runId=${encodeURIComponent(state.runId)}`}
        className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      >
        Full history
      </Link>}
    </div>
  );
}

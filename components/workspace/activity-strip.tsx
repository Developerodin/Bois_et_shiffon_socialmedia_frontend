"use client";

import { eventsUrl, type AgentEvent } from "@/components/agents/api";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { useReveal } from "@/components/ui/skeleton";
import { ActivityLoading } from "@/components/workspace/overview-skeletons";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { useMediaQuery } from "@/lib/media-query";
import { readable } from "@/lib/agent-message";
import { personaLabel } from "@/lib/nav";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { agentLabel } from "@/lib/workspace-view";

const SHOWN = 3;
/** Newest first; the server sends the latest few, oldest first. */
const pickEvents = (d: { events: AgentEvent[] }) => [...d.events].reverse();

/** The agents' latest steps, on one line above the Overview's panels. Mounted only for roles that can read agents. */
export function ActivityStrip({ base }: { base: string }) {
  // Tailwind's sm: under it the line below is hidden, so nothing is asked for.
  const shown = useMediaQuery("(min-width: 640px)");
  const { data, failed } = useJob(eventsUrl(base, SHOWN), { pick: pickEvents as (d: never) => AgentEvent[], intervals: JOB_INTERVALS.always, off: !shown });
  const { fmt } = useBrandTimes(base);
  return <ActivityLine events={data} failed={failed} fmt={(iso) => fmt(iso, "full")} />;
}

/**
 * The strip itself: one line of a fixed height whatever it holds, so the panels under it never move. Under `lg`, where
 * one panel shows at a time, only the latest step fits; a phone has the Agent Log tab instead. Not a live region: it
 * changes every few seconds while agents work.
 */
export function ActivityLine({ events, failed, fmt }: { events: AgentEvent[] | null; failed: boolean; fmt: (iso: string) => string }) {
  const reveal = useReveal(events === null);
  return (
    <section aria-labelledby="activity-h" className="hidden h-10 shrink-0 items-center gap-4 overflow-hidden px-4 text-meta text-muted-foreground sm:flex">
      <h2 id="activity-h" className="shrink-0 text-section text-foreground">
        Agent activity
      </h2>
      {events === null ? (
        failed ? <p>Couldn&rsquo;t load the latest activity.</p> : <ActivityLoading />
      ) : events.length === 0 ? (
        <p>No activity yet</p>
      ) : (
        <ol className={cn("flex min-w-0 flex-1 gap-6", reveal)}>
          {events.map((e, i) => {
            const who = personaLabel(e.agentKey) ?? agentLabel(e.agentKey);
            const line = readable(e.message);
            return (
              <li key={e.id} title={`${fmt(e.createdAt)} · ${who} · ${line}`} className={cn("min-w-0 flex-1 truncate", i > 0 && "hidden lg:block")}>
                <time dateTime={e.createdAt}>{timeAgo(e.createdAt)}</time>
                {" · "}
                <span className="font-medium text-foreground">{who}</span>
                {" · "}
                {line}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

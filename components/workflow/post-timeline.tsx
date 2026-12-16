"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { request } from "@/components/settings/api";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { agentRunLine, mainVersionText, timelineSteps, typeChangeText, type PostTimeline as Timeline } from "@/lib/post-timeline";
import { cn } from "@/lib/utils";

/**
 * A post's timeline in the post view: its steps from idea to published, each with its date when a row records it, the
 * next step muted, and apart from them the agents' runs on it (for people who read the agent log). Reloads when the
 * post's status or latest version changes (`refreshKey`). A failed load shows nothing: the rest of the view still works.
 * Dates in the brand's zone, the viewer's beside them when it differs. `onShown`: told whether it shows (the post
 * drawer's section strip lists it only then); its heading (tabIndex -1) takes focus when the strip goes to it
 * (SectionStrip, through goToSection).
 */
export function PostTimeline({ base, itemId, refreshKey, onShown, needsPerson = false }: { base: string; itemId: string; refreshKey: string; onShown?: (shown: boolean) => void; /** The draft waits for a person (timelineSteps). */ needsPerson?: boolean }) {
  const times = useBrandTimes(base);
  const [data, setData] = useState<Timeline | null>(null);
  useEffect(() => {
    let live = true;
    request<Timeline>(`${base}/content/${encodeURIComponent(itemId)}/timeline`)
      .then((t) => {
        if (live) setData(t);
      })
      .catch(() => {
        if (live) setData(null);
      });
    return () => {
      live = false;
    };
  }, [base, itemId, refreshKey]);
  const shown = !!data && data.itemId === itemId;
  useEffect(() => {
    onShown?.(shown);
    return () => onShown?.(false);
  }, [shown, onShown]);
  if (!data || !shown) return null;
  const steps = timelineSteps(data, needsPerson);

  return (
    <section aria-labelledby="timeline-h" className="border-t border-border pt-5">
      <h2 id="timeline-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">Timeline</h2>
      <ol className="mt-3 flex flex-col gap-1.5 text-sm">
        {steps.map((s) => (
          <li key={s.key} className={cn("flex items-center gap-2", s.next && "text-muted-foreground")}>
            <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full", s.next ? "border border-border" : "bg-primary text-primary-foreground")}>
              {!s.next && <Check className="size-3" />}
            </span>
            <span>{s.next ? `Next: ${s.label}` : s.label}</span>
            {s.at && <span className="ml-auto text-xs text-muted-foreground">{times.fmt(s.at)}</span>}
          </li>
        ))}
      </ol>
      {data.mainVersions && data.mainVersions.length > 0 && (
        <ul aria-label="Main version changes" className="mt-3 flex flex-col gap-1.5 text-sm">
          {data.mainVersions.map((m) => (
            <li key={m.version} className="flex items-center gap-2">
              <span className="min-w-0 break-words">{mainVersionText(m)}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">{times.fmt(m.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {data.typeChanges && data.typeChanges.length > 0 && (
        <ul aria-label="Type changes" className="mt-3 flex flex-col gap-1.5 text-sm">
          {data.typeChanges.map((t) => (
            <li key={t.version} className="flex items-center gap-2">
              <span className="min-w-0 break-words">{typeChangeText(t)}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">{times.fmt(t.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {data.agents && data.agents.length > 0 && (
        <>
          <h3 className="mt-4 text-xs font-semibold text-muted-foreground">Agents on this post</h3>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {data.agents.map((a) => {
              const line = agentRunLine(a);
              return (
                <li key={a.runId} className="flex flex-col">
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{line.name}</span>
                    <span className={cn("rounded-badge px-2 py-0.5 text-xs", a.status === "FAILED" ? "bg-destructive/10 text-destructive" : "bg-muted")}>{line.state}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{times.fmt(a.lastAt)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">{a.message}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

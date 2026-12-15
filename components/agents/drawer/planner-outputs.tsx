"use client";

import { StatusBadge } from "@/components/ui/status-badge";
import { ReadyToPlan } from "@/components/agents/drawer/ready-to-plan";
import { DrawerSection, LatestRun, OpenPost, runItems, Stat, WaitingNow } from "@/components/agents/drawer/shared";
import type { DrawerData } from "@/components/agents/drawer/types";
import { useBrandTimes } from "@/components/shell/brand-zone";
import type { ContentItem } from "@/components/workspace/content-panels";
import { FromIdea } from "@/components/workspace/from-idea";
import { ChangeDateButton } from "@/components/workspace/post-date-field";
import { briefProducts, groupBy, plannerSummary } from "@/lib/agent-drawer";
import { CHANNEL_LABEL, STATUS_LABEL } from "@/lib/post-labels";
import { zoneDay } from "@/lib/zoned-time";

/** The brand's day of `iso` ("4 Dec"): a date-only display of an instant shows the brand's day. */
const day = (iso: string, zone: string) => new Date(iso).toLocaleDateString(undefined, { timeZone: zone, day: "numeric", month: "short" });
const channelName = (c: string) => CHANNEL_LABEL[c] ?? c;

/** The Planner's latest run in numbers, from the planned posts the list could read. Nothing is guessed. `zone`: the brand's. */
export function PlannerSummary({ items, zone }: { items: ContentItem[]; zone: string }) {
  const s = plannerSummary(items);
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-muted/50 px-3 py-3 @sm:grid-cols-4">
      <Stat label="Posts planned" value={s.posts} />
      <Stat label="Channels" value={s.channels.length} />
      {s.products !== null && <Stat label="Products" value={s.products} />}
      <Stat label="Dates" value={s.from && s.to ? (zoneDay(new Date(s.from), zone) === zoneDay(new Date(s.to), zone) ? day(s.from, zone) : `${day(s.from, zone)} – ${day(s.to, zone)}`) : "No dates"} />
    </dl>
  );
}

/** Planner Outputs: the shortlisted ideas ready to plan, the latest run's planned posts by channel, then what still waits for a brief across the brand. */
export function PlannerOutputs({ d }: { d: DrawerData }) {
  const { zones, fmt } = useBrandTimes(d.base);
  return (
    <>
      <ReadyToPlan base={d.base} perms={d.perms} onOpenPost={d.onOpenPost} />
      <LatestRun d={d} noun="planned posts">
        {(items) => (
          <>
            <PlannerSummary items={items} zone={zones.brand} />
            {groupBy(items, (p) => p.channel).map((g) => (
              <div key={g.key} className="flex flex-col gap-1.5">
                <p className="text-xs text-muted-foreground">{channelName(g.key)} · {g.items.length}</p>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {g.items.map((p) => {
                    const products = briefProducts(p.brief);
                    return (
                      <li key={p.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm">{p.title}</p>
                          <FromIdea item={p} />
                          <p className="break-words text-xs text-muted-foreground">
                            <ChangeDateButton base={d.base} item={p} perms={d.perms} text={p.scheduledFor ? fmt(p.scheduledFor) : "No date"} />
                            {products.length > 0 && ` · ${products.join(", ")}`}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <StatusBadge status={p.status} quiet>{STATUS_LABEL[p.status] ?? p.status}</StatusBadge>
                          <OpenPost id={p.id} onOpenPost={d.onOpenPost} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </>
        )}
      </LatestRun>
      <WaitingNow d={d} />
    </>
  );
}

/** Planner Overview numbers: its latest run's summary when read. */
export function PlannerOverview({ d }: { d: DrawerData }) {
  const { zones } = useBrandTimes(d.base);
  const read = runItems(d);
  if (!read || !read.items.length) return null;
  return (
    <DrawerSection id="planner-sum-h" title="Latest run" scope="From the posts it planned">
      <PlannerSummary items={read.items} zone={zones.brand} />
    </DrawerSection>
  );
}

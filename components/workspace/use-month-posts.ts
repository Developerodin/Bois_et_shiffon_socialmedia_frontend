"use client";

import { useEffect, useMemo } from "react";
import type { ContentItem } from "@/components/workspace/content-panels";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { filterItems, localFilter, type CalendarFilter } from "@/lib/calendar-filter";
import { gridRange, groupByDay, monthGrid } from "@/lib/calendar-month";

/** A filtered product as the server names it. */
export type FilterProduct = { id: string; name: string; imageUrl: string | null; sku: string | null };
type RangeAnswer = { items: ContentItem[]; truncated?: boolean; filterProducts?: FilterProduct[] };
// Module-level: useJob restarts its polling when `pick` changes.
const pickRange = (d: RangeAnswer) => d;

/**
 * A month's dated posts, for the calendar's Month and Preview: their own read of the month grid's dates (?from&to, so
 * past months show), the same URL for both, so switching between them reads nothing new. `byDay`: the posts the filters
 * leave, by day in `zone` (the brand's). `onItems` gets the unfiltered posts and the grid's start they were read for.
 */
export function useMonthPosts({ base, filter, me, month, zone, onItems }: { base: string; filter: CalendarFilter; me: string | null; month: { y: number; m: number }; zone: string; onItems: (items: ContentItem[], from: string) => void }) {
  // The grid's days in the brand's zone: a post at 01:00 on the 3rd in Kolkata (19:30 UTC on the 2nd) is on the 3rd.
  const { from, to } = useMemo(() => gridRange(monthGrid(month.y, month.m), zone), [month.y, month.m, zone]);
  // A month that is all past changes rarely: polled slower. ponytail: one cached read per month looked at, polled while the view is open.
  const past = new Date(to).getTime() <= Date.now();
  // The product filter is read on the server (any variant of each product), as the list's is.
  const product = filter.product?.length ? `&product=${encodeURIComponent(filter.product.join(","))}` : "";
  const { data, failed, reload } = useJob(`${base}/content?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${product}`, {
    pick: pickRange as (d: never) => RangeAnswer,
    intervals: past ? JOB_INTERVALS.preview : JOB_INTERVALS.always,
  });
  const byDay = useMemo(() => groupByDay(data ? filterItems(data.items, localFilter(filter, data), me, new Date(), zone) : [], zone), [data, filter, me, zone]);
  // Reported only when what the filters and a channel's counts read changes (a post, its channel, campaign or status,
  // or the month), not on every poll.
  const itemsKey = data ? `${from}|${data.items.map((i) => `${i.id}:${i.channel}:${i.campaign?.id ?? i.campaignId ?? ""}:${i.status}`).join()}` : null;
  useEffect(() => {
    if (data) onItems(data.items, from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, onItems]);
  return { data, byDay, failed, reload };
}

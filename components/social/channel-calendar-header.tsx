"use client";

import Link from "next/link";
import { ChartColumn, X } from "lucide-react";
import { ChannelConnection, type Conns } from "@/components/social/channel-connection";
import { Button } from "@/components/ui/button";
import { analyticsFor, analyticsHref } from "@/lib/channel-analytics";
import { channelIcon } from "@/lib/post-labels";
import { channelName } from "@/lib/social-channels";

export type ChannelCounts = { scheduled: number; awaiting: number; published: number };

/**
 * The context line a channel's calendar opens with (cf_channel set): its mark, "<Channel> calendar", its connection state
 * and, once the posts it counts are loaded, how many are scheduled, awaiting approval and published over `range` (which
 * says what they cover). "All channels" clears only the channel, keeping the other filters. New post starts on this
 * channel (lib/new-post.ts composeChoices).
 */
export function ChannelCalendarHeader({ channel, conns, counts, range, onReset, analytics = false }: { channel: string; conns: Conns; counts: ChannelCounts | null; range: string; onReset: () => void; /** analytics.read: link to the channel's numbers on the Analytics page. */ analytics?: boolean }) {
  const Icon = channelIcon(channel);
  const accounts = analytics ? analyticsFor(channel) : null;
  const name = channelName(channel);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {/* The page's h1 is "Content calendar" (screen-reader only); a channel's calendar is its section, beside the month's h2. */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent">
          <Icon aria-hidden className="size-4" />
        </span>
        <h2 className="truncate text-sm font-semibold">{name} calendar</h2>
      </div>
      <ChannelConnection filter={channel} conns={conns} detail={false} />
      {counts && (
        <p className="text-xs text-muted-foreground">
          <span className="tabular-nums">{counts.scheduled}</span> scheduled &middot; <span className="tabular-nums">{counts.awaiting}</span> awaiting approval &middot; <span className="tabular-nums">{counts.published}</span> published
          <span> &middot; {range}</span>
        </p>
      )}
      {Array.isArray(accounts) && (
        <Button asChild size="sm" variant="ghost" className="ml-auto">
          <Link href={analyticsHref(accounts[accounts.length - 1])}>
            <ChartColumn aria-hidden />
            Analytics
          </Link>
        </Button>
      )}
      <Button size="sm" variant="ghost" className={Array.isArray(accounts) ? undefined : "ml-auto"} onClick={onReset}>
        <X aria-hidden />
        All channels
      </Button>
    </div>
  );
}

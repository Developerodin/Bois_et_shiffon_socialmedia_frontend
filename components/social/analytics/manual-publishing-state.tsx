"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { request } from "@/components/settings/api";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { Bar, LoadingArea, Reveal } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import type { ContentItem } from "@/components/workspace/content-panels";
import type { ManualChannel } from "@/lib/analytics-channels";
import { calendarHref } from "@/lib/calendar-filter";
import { STATUS_LABEL } from "@/lib/post-labels";
import { attentionPosts } from "@/lib/social-channels";
import { AnalyticsEmptyState } from "./analytics-states";
import type { Icon } from "./channel-icons";

/** The channel's next posts: awaiting approval and coming up (lib/social-channels attentionPosts), soonest first, undated last. */
export function plannedPosts(items: readonly ContentItem[], postChannel: string, now: Date, n = 5): ContentItem[] {
  const { awaiting, upcoming } = attentionPosts(
    items.filter((i) => i.channel === postChannel),
    now,
    n,
  );
  const at = (i: ContentItem) => (i.scheduledFor ? Date.parse(i.scheduledFor) : Infinity);
  return [...awaiting, ...upcoming].sort((a, b) => at(a) - at(b)).slice(0, n);
}

/**
 * A channel whose numbers aren't read: published by hand (`hand`: X, and LinkedIn without a Page), or LinkedIn with a
 * Page or while that isn't known. Instead of an empty dashboard, what happens to its posts, Plan posts (and the ones already out, on the calendar's Published
 * filter), and its next planned posts from the calendar's list (GET content, filtered here). The list is a help, not the point: when it can't be read, it is just left out.
 */
export function ManualPublishingState({ base, channel, hand, icon, status }: { base: string; channel: ManualChannel; hand: boolean | null; icon: Icon; status?: ReactNode }) {
  const { fmt } = useBrandTimes(base);
  const [items, setItems] = useState<ContentItem[] | null | "failed">(null);
  useEffect(() => {
    let live = true;
    request<{ items: ContentItem[] }>(`${base}/content`).then(
      (r) => live && setItems(r.items),
      () => live && setItems("failed"),
    );
    return () => {
      live = false;
    };
  }, [base]);
  const planned = Array.isArray(items) ? plannedPosts(items, channel.postChannel, new Date()) : null;

  return <ManualCard channel={channel} hand={hand} icon={icon} status={status} aside={items === "failed" ? undefined : <Planned channel={channel} posts={planned} fmt={fmt} />} />;
}

/** The card itself: all of it known but `aside`'s posts. */
export function ManualCard({ channel, hand, icon, status, aside }: { channel: ManualChannel; /** null: not known yet (the connections are being read). */ hand: boolean | null; icon: Icon; status?: ReactNode; aside?: ReactNode }) {
  return (
    <AnalyticsEmptyState
      still
      icon={icon}
      status={status}
      title={hand === null ? channel.label : hand ? `${channel.label} is published by hand` : `${channel.label}'s numbers aren't here yet`}
      primary={
        <Button asChild size="sm">
          <Link href={channel.calendar}>
            <CalendarPlus aria-hidden />
            Plan {channel.label} posts
          </Link>
        </Button>
      }
      secondary={
        <Button asChild size="sm" variant="outline">
          <Link href={calendarHref({ channel: channel.postChannel, status: "published" })}>See published posts</Link>
        </Button>
      }
      aside={aside}
    >
      {hand === null ? <Bar className="h-10 w-full max-w-80" /> : <>{hand ? <>{channel.workflow} Because the posts don&apos;t go out through a connection, {channel.label} sends no numbers here:</> : <>{channel.label} posts are planned and approved here, but their numbers aren&apos;t read yet:</>} reach, likes and the rest are in {channel.label}&apos;s own analytics.</>}
    </AnalyticsEmptyState>
  );
}

export function Planned({ channel, posts, fmt }: { channel: ManualChannel; posts: ContentItem[] | null; fmt: (iso: string) => string }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">Coming up on {channel.label}</p>
        <Link href={channel.calendar} className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Open in calendar
        </Link>
      </div>
      <Reveal loading={posts === null}>
      {posts === null ? (
        <LoadingArea label="Loading planned posts" className="flex flex-col">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex h-11 items-center justify-between gap-3">
              <Bar className="w-48 shrink" />
              <Bar className="w-20" />
            </div>
          ))}
        </LoadingArea>
      ) : posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing planned for {channel.label} yet.</p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {posts.map((p) => (
            <li key={p.id}>
              <Link href={calendarHref({ channel: channel.postChannel }, p.id)} title={p.title} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-1.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <span className="min-w-[8rem] flex-1 truncate text-sm">{p.title || "Untitled"}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{p.scheduledFor ? fmt(p.scheduledFor) : "No date"}</span>
                <StatusBadge quiet status={p.status}>
                  {STATUS_LABEL[p.status] ?? p.status}
                </StatusBadge>
              </Link>
            </li>
          ))}
        </ul>
      )}
      </Reveal>
    </div>
  );
}

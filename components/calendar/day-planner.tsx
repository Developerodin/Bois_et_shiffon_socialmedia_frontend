"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarPlus, Copy, Lightbulb, Sparkles } from "lucide-react";
import { ReadyIdea } from "@/components/agents/drawer/ready-to-plan";
import { usePlanPost } from "@/components/agents/drawer/plan-post-dialog";
import { ListSkeleton } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import type { Conns } from "@/components/social/channel-connection";
import { Button } from "@/components/ui/button";
import { LoadFailed } from "@/components/ui/load-failed";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusText, type ContentItem, type Opportunity } from "@/components/workspace/content-panels";
import { ChangeDateButton } from "@/components/workspace/post-date-field";
import { AlsoOnChannel, canCopy } from "@/components/workspace/post-editor/also-on-channel";
import { useIdeasPages } from "@/components/workspace/use-ideas-pages";
import { fetchShared, JOB_INTERVALS, refetchShared } from "@/components/workspace/use-job";
import { itemCount, newPostTime } from "@/lib/calendar-month";
import { draftsToDate, plannedPosts, platformFilter, platformProvider, platformsOf, postsToCopy, weekOf, weekPlan } from "@/lib/day-planner";
import type { IdeasFilter } from "@/lib/ideas-filter";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { onChannel } from "@/lib/calendar-filter";
import { badgeStatus, channelIcon, channelText } from "@/lib/post-labels";
import { channelName, connectionState } from "@/lib/social-channels";
import { cn } from "@/lib/utils";
import { agentsOfferedOn } from "@/lib/workflow";
import { formatter, shortDay, zoneDay, type Zones } from "@/lib/zoned-time";
import { POST_TICKS, postDateRefusal, postGroup, tickOfChannel } from "@/shared";

/** What the calendar gives the planner beside the posts; an action it leaves out (no permission) isn't offered. */
export type PlannerActions = {
  perms: readonly string[];
  conns: Conns;
  onNewPost?: (day: string) => void;
  onAgents?: (day: string) => void;
  onOpenIdeas?: () => void;
};

const FEW = 3;
const HEAD = "text-sm font-semibold focus-visible:outline-none";
const LIST = "divide-y divide-border border-y border-border";
const NOTE = "text-sm text-muted-foreground";
const inWords = (day: string, options: Intl.DateTimeFormatOptions) => formatter(undefined, { timeZone: "UTC", ...options }).format(new Date(`${day}T12:00:00Z`));
type WeekPlan = ReturnType<typeof weekPlan<ContentItem>>;
const weekWords = (week: WeekPlan, today: string) => (week.days.some((d) => d.day === today) ? "this week" : "that week");
const listed = (words: readonly string[]) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(words);

/**
 * A day without posts in the calendar's Preview, as a place to plan it: what the day and its week hold, the ways to fill
 * it, and what already waits (shortlisted ideas, posts without a date, posts to copy). Every action opens a window or list
 * the app already has. The channel filter applies to all of it; the other filters never reach here (preview-view.tsx).
 *
 * The week and drafts come from reads the calendar has; only the shortlisted ideas are read here, while this shows.
 * Failure modes: the ideas' read fails alone, with Try again. A month cut at 500 posts claims no gaps. A day that is over
 * offers no scheduling. A post landing on the day meanwhile replaces this view, but not under an open Plan post window
 * (`onHold`); a date or channel copy being typed then is lost, which the poll makes rare.
 */
export function DayPlanner({ base, day, today, zones, channel, items, truncated, list, monthEmpty, actions, more, onOpen, onPickDay, onHold, onLeave, boxRef, className }: {
  base: string;
  day: string;
  today: string;
  zones: Zones;
  /** The calendar's channel filter. */
  channel?: string;
  /** The month's posts, before the filters. */
  items: readonly ContentItem[];
  truncated: boolean;
  /** The calendar's list (open posts and the last 30 days), before the filters: the drafts, and more posts to copy. */
  list: readonly ContentItem[];
  /** Nothing is planned in the month on these channels. */
  monthEmpty: boolean;
  actions: PlannerActions;
  /** Buttons of the view's own, after the day's. */
  more?: ReactNode;
  onOpen: (id: string) => void;
  onPickDay: (day: string) => void;
  /** Whether a window with choices is open here. */
  onHold: (open: boolean) => void;
  /** This goes away while keyboard focus is in it. */
  onLeave: () => void;
  /** The whole planner, to take that focus back. */
  boxRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
}) {
  const { perms, conns, onNewPost, onAgents, onOpenIdeas } = actions;
  const zone = zones.brand;
  // Null once no whole hour is left: nothing can be scheduled on it any more.
  const over = newPostTime(day, new Date(), zone) === null;
  const on = channel ? channelName(channel) : null;
  const planned = useMemo(() => plannedPosts(items, channel), [items, channel]);
  const week = weekPlan(planned, weekOf(day), zone);
  const thatWeek = weekWords(week, today);
  const elsewhere = channel ? plannedPosts(items).filter((p) => zoneDay(new Date(p.scheduledFor!), zone) === day).length : 0;
  const drafts = useMemo(() => draftsToDate(list, channel), [list, channel]);
  const all = useMemo(() => [...new Map([...items, ...list].map((p) => [p.id, p])).values()], [items, list]);
  const canCreate = perms.includes("content.create");
  const copies = useMemo(() => {
    if (!canCreate) return [];
    const free = (p: ContentItem) => {
      const taken = all.filter((o) => postGroup(o) === postGroup(p)).map((o) => tickOfChannel(o.channel));
      return POST_TICKS.some((t) => !taken.includes(t));
    };
    return postsToCopy(all, (p) => canCopy(p) && free(p), channel);
  }, [all, canCreate, channel]);
  const ideasOn = useFeatureOn("scout-ideas");

  const leave = useRef(onLeave);
  leave.current = onLeave;
  useLayoutEffect(() => {
    const el = boxRef.current;
    return () => {
      if (el?.contains(document.activeElement)) leave.current();
    };
  }, [boxRef]);
  const copyHead = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  return (
    <div ref={boxRef} tabIndex={-1} role="group" aria-labelledby={titleId} data-day-planner className={cn("flex min-w-0 flex-col gap-6 rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={titleId} className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight">
            {inWords(day, { weekday: "long", day: "numeric", month: "long" })}
            {day === today && <StatusBadge quiet tone="muted">Today</StatusBadge>}
          </h3>
          <p role="status" className="text-sm font-medium">{on ? `No ${on} posts scheduled` : "No posts scheduled"}</p>
          {monthEmpty ? (
            <p className={NOTE}>Nothing planned this month</p>
          ) : (
            <p className={cn(NOTE, "tabular-nums")}>{week.total ? `${itemCount(week.total)} ${thatWeek}, on ${itemCount(week.onDays, ["day", "days"])}` : `Nothing planned ${thatWeek}`}</p>
          )}
          {on && <p className={NOTE}>Showing {on} only.{elsewhere > 0 && ` ${itemCount(elsewhere)} on other channels this day.`}</p>}
          {over && <p className={NOTE}>{day < today ? "This day is over, so nothing can be scheduled on it." : "Today is almost over, so nothing more can be scheduled on it."} Pick another day to plan.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!over && onNewPost && <Button size="sm" onClick={() => onNewPost(day)}><CalendarPlus aria-hidden />New post on this day</Button>}
          {!over && onAgents && agentsOfferedOn(day, today, zone) && <Button size="sm" variant="outline" onClick={() => onAgents(day)}><Sparkles aria-hidden />Generate with agents</Button>}
          {onOpenIdeas && <Button size="sm" variant="outline" onClick={onOpenIdeas}><Lightbulb aria-hidden />Explore ideas</Button>}
          {!over && copies.length > 0 && <Button size="sm" variant="outline" onClick={() => { copyHead.current?.scrollIntoView?.({ block: "nearest" }); copyHead.current?.focus(); }}><Copy aria-hidden />Repurpose a post</Button>}
          {more}
        </div>
      </header>
      <div className={cn("grid min-w-0 gap-6", !over && "@min-[1160px]/cal:grid-cols-[minmax(0,1fr)_20rem] @min-[1160px]/cal:items-start")}>
        {!over && (
          <div className="flex min-w-0 flex-col gap-6">
            {ideasOn && <Ideas base={base} day={day} channel={channel} on={on} perms={perms} onOpen={onOpen} onHold={onHold} />}
            <Drafts base={base} day={day} drafts={drafts} on={on} perms={perms} onOpen={onOpen} />
            {copies.length > 0 && <Copies base={base} posts={copies} zone={zone} headRef={copyHead} />}
          </div>
        )}
        <Week day={day} today={today} week={week} channel={channel} conns={conns} truncated={truncated} onPickDay={onPickDay} />
      </div>
    </div>
  );
}

/** The shortlisted ideas, a few until all are asked for, each planned in the Planner's own window. */
function Ideas({ base, day, channel, on, perms, onOpen, onHold }: { base: string; day: string; channel?: string; on: string | null; perms: readonly string[]; onOpen: (id: string) => void; onHold: (open: boolean) => void }) {
  const filter = useMemo<IdeasFilter>(() => ({ status: "shortlisted", platforms: channel ? platformsOf(channel) : [] }), [channel]);
  const ideas = useIdeasPages<Opportunity>(base, filter, perms.includes("agents.read"), JOB_INTERVALS.agentWatch);
  const { hide, refresh, items } = ideas;
  const [all, setAll] = useState(false);
  const head = useId();
  const onPlanned = useCallback((id: string) => {
    hide([id]);
    void refresh();
  }, [hide, refresh]);
  const { plan, dialog } = usePlanPost({ base, perms, onOpenPost: onOpen, onPlanned, onMoved: refresh, focusId: head, day });
  const open = !!dialog;
  useEffect(() => {
    onHold(open);
    return () => onHold(false);
  }, [open, onHold]);
  const total = ideas.total === null ? null : Math.max(0, ideas.total - ideas.hiddenCount);
  // Those a workflow holds can't be planned here: after the others.
  const rows = [...(items ?? [])].sort((a, b) => Number(!!a.inWorkflow) - Number(!!b.inWorkflow));
  return (
    <section aria-labelledby={head} className="flex min-w-0 flex-col gap-2">
      <h4 id={head} tabIndex={-1} className={HEAD}>Shortlisted ideas{total ? ` (${total})` : ""}</h4>
      {!items ? (
        ideas.failed ? <LoadFailed what="the shortlisted ideas" onRetry={() => void ideas.reload()} /> : <ListSkeleton label="Loading the shortlisted ideas" rows={2} />
      ) : !rows.length ? (
        <p className={NOTE}>{on ? `No shortlisted ideas for ${on}.` : "No shortlisted ideas."}</p>
      ) : (
        <>
          <ul aria-labelledby={head} className={LIST}>
            {(all ? rows : rows.slice(0, FEW)).map((o) => <ReadyIdea key={o.id} idea={o} plan={plan} variant="outline" className="py-2.5" />)}
          </ul>
          {!all && rows.length > FEW ? (
            <ShowAll n={total ?? rows.length} what="ideas" onShow={() => setAll(true)} />
          ) : (
            ideas.hasMore && <Button size="sm" variant="ghost" className="self-start" disabled={ideas.more === "loading"} onClick={() => void ideas.loadMore()}>{ideas.more === "loading" ? "Loading…" : "Load more ideas"}</Button>
          )}
          {ideas.more === "failed" && <p role="alert" className="text-xs text-destructive">Couldn&rsquo;t load more. Try again.</p>}
          {ideas.failed && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh. Showing the last update.</p>}
        </>
      )}
      {dialog}
    </section>
  );
}

const ShowAll = ({ n, what, onShow }: { n: number; what: string; onShow: () => void }) => (
  <Button size="sm" variant="ghost" className="self-start" onClick={onShow}>Show all {n} {what}</Button>
);

function PostLine({ item, zone, onOpen }: { item: ContentItem; zone?: string; onOpen?: (id: string) => void }) {
  const Mark = channelIcon(item.channel);
  return (
    <div className="flex min-w-0 flex-1 basis-48 flex-col items-start gap-1">
      {onOpen ? (
        <button type="button" onClick={() => onOpen(item.id)} aria-label={`Open post: ${item.title}`} className="max-w-full rounded-sm text-left text-sm font-medium break-words underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">{item.title}</button>
      ) : (
        <p className="max-w-full text-sm font-medium break-words">{item.title}</p>
      )}
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><Mark aria-hidden className="size-3.5 shrink-0" />{channelText(item)}</span>
        {zone && <span className="tabular-nums">{item.scheduledFor ? shortDay(item.scheduledFor, zone) : "No date"}</span>}
        <StatusBadge quiet status={badgeStatus(item)}>{statusText(item)}</StatusBadge>
      </span>
    </div>
  );
}

/** The posts without a date, each with its real status, to open or to date. */
function Drafts({ base, day, drafts, on, perms, onOpen }: { base: string; day: string; drafts: readonly ContentItem[]; on: string | null; perms: readonly string[]; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const id = useId();
  const head = useRef<HTMLHeadingElement>(null);
  // The row just dated leaves with the button focus went back to: focus then goes to the heading.
  const dated = useRef<string | null>(null);
  useEffect(() => {
    if (dated.current === null || drafts.some((p) => p.id === dated.current)) return;
    dated.current = null;
    const timer = setTimeout(() => {
      const at = document.activeElement;
      if (!at || at === document.body || at.closest("[role=dialog][data-state=closed]")) head.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [drafts]);
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h4 id={id} ref={head} tabIndex={-1} className={HEAD}>Drafts without a date{drafts.length ? ` (${drafts.length})` : ""}</h4>
      {!drafts.length ? (
        <p className={NOTE}>{on ? `No ${on} drafts waiting for a date.` : "No drafts waiting for a date."}</p>
      ) : (
        <>
          <ul aria-labelledby={id} className={LIST}>
            {(all ? drafts : drafts.slice(0, FEW)).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
                <PostLine item={p} onOpen={onOpen} />
                {!postDateRefusal(p.status, new Set(perms)) && (
                  <ChangeDateButton base={base} item={p} perms={perms} text="No date" day={day} onSaved={() => (dated.current = p.id)} trigger={<Button size="sm" variant="outline" aria-label={`Set date: ${p.title}`}>Set date</Button>} />
                )}
              </li>
            ))}
          </ul>
          {!all && drafts.length > FEW && <ShowAll n={drafts.length} what="drafts" onShow={() => setAll(true)} />}
        </>
      )}
    </section>
  );
}

/** Posts to put on another channel with the editor's own Add channel, one open at a time. */
function Copies({ base, posts, zone, headRef }: { base: string; posts: readonly ContentItem[]; zone: string; headRef: React.RefObject<HTMLHeadingElement | null> }) {
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  const made = () => {
    void fetchShared(`${base}/content`, true).catch(() => undefined);
    refetchShared(`${base}/content?`);
  };
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h4 id={id} ref={headRef} tabIndex={-1} className={HEAD}>Repurpose a post</h4>
      <p className={NOTE}>Copy a post to another channel, with its own text. A copy of a post whose date has passed has no date yet: it then waits under Drafts without a date.</p>
      <ul aria-labelledby={id} className={LIST}>
        {posts.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <PostLine item={p} zone={zone} />
              <Button size="sm" variant="outline" aria-expanded={open === p.id} aria-label={`Copy to another channel: ${p.title}`} onClick={() => setOpen(open === p.id ? null : p.id)}>Copy to another channel</Button>
            </div>
            {open === p.id && <AlsoOnChannel url={`${base}/content/${encodeURIComponent(p.id)}`} item={p} waits={false} heading="h5" onMade={made} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The week in real counts: each day (to pick), the days still free, and what each connected channel has. */
function Week({ day, today, week, channel, conns, truncated, onPickDay }: { day: string; today: string; week: WeekPlan; channel?: string; conns: Conns; truncated: boolean; onPickDay: (day: string) => void }) {
  const weekId = useId();
  const thatWeek = weekWords(week, today);
  const channelsId = useId();
  const free = week.days.filter((d) => d.day >= today && !d.count).map((d) => inWords(d.day, { weekday: "short" }));
  const accounts = conns && typeof conns === "object" ? conns : null;
  const rows = accounts
    ? platformsOf(channel).flatMap((k) => {
        const provider = platformProvider(k);
        const state = provider && connectionState([provider], accounts.list, accounts.names);
        return state && (state.kind === "connected" || state.kind === "reconnect") ? [{ k, broken: state.kind === "reconnect" ? state : null, count: week.posts.filter((p) => onChannel(p, platformFilter(k))).length }] : [];
      })
    : [];
  return (
    <aside aria-label="The week" className="flex min-w-0 flex-col gap-5 rounded-card border border-card-line bg-card p-4">
      <section aria-labelledby={weekId} className="flex flex-col gap-3">
        <h4 id={weekId} className={HEAD}>{thatWeek === "this week" ? "This week" : `Week of ${inWords(week.days[0]!.day, { day: "numeric", month: "short" })}`}</h4>
        <ol aria-labelledby={weekId} className="grid grid-cols-7 gap-1">
          {week.days.map((d) => (
            <li key={d.day}>
              <button
                type="button"
                aria-pressed={d.day === day}
                onClick={() => d.day !== day && onPickDay(d.day)}
                className={cn(
                  "flex min-h-11 w-full flex-col items-center rounded-inset py-1 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  d.day === day ? "bg-muted ring-1 ring-inset ring-control" : "hover:bg-muted",
                )}
              >
                <span className="sr-only">{`${inWords(d.day, { weekday: "long", day: "numeric", month: "long" })}${d.day === today ? ", today" : ""}, ${itemCount(d.count)}`}</span>
                <span aria-hidden className="text-muted-foreground">{inWords(d.day, { weekday: "short" })}</span>
                <span aria-hidden className={cn(d.day === today && "underline decoration-2 underline-offset-4")}>{Number(d.day.slice(8))}</span>
                <span aria-hidden className={d.count ? "font-semibold" : "text-muted-foreground"}>{d.count || "–"}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="text-sm tabular-nums">{week.total ? `${itemCount(week.total)} on ${itemCount(week.onDays, ["day", "days"])}, ${week.published} published` : `No posts ${thatWeek}`}</p>
        {truncated ? <p className={NOTE}>Only the month&rsquo;s first 500 posts are counted.</p> : free.length > 0 && week.total > 0 && <p className={NOTE}>Nothing on {listed(free)}</p>}
      </section>
      {conns !== "hidden" && (
        <section aria-labelledby={channelsId} className="flex flex-col gap-2">
          <h4 id={channelsId} className={HEAD}>Connected channels</h4>
          {conns === null ? (
            <p role="status" className={NOTE}>Checking the channels…</p>
          ) : conns === "failed" ? (
            <p className={NOTE}>Couldn&rsquo;t load the channels.</p>
          ) : !rows.length ? (
            <p className={NOTE}>{channel ? `${channelName(channel)} isn’t connected.` : "No channel is connected yet."}</p>
          ) : (
            <ul aria-labelledby={channelsId} className="flex flex-col divide-y divide-border">
              {rows.map(({ k, broken, count }) => {
                const Mark = channelIcon(platformFilter(k));
                return (
                  <li key={k} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm first:pt-0 last:pb-0">
                    <Mark aria-hidden className="size-4 shrink-0" />
                    <span>{PLATFORM_LABEL[k]}</span>
                    {broken && <StatusBadge quiet tone={broken.tone}>{broken.label}</StatusBadge>}
                    <span className={cn("ml-auto tabular-nums", !count && "text-muted-foreground")}>{count || truncated ? itemCount(count) : `Nothing planned ${thatWeek}`}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </aside>
  );
}

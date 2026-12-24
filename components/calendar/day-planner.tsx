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
import { asideText, countOn, draftsToDate, plannedPosts, platformFilter, platformProvider, platformsOf, postsToCopy, undatedCut, weekOf, weekPlan } from "@/lib/day-planner";
import type { IdeasFilter } from "@/lib/ideas-filter";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { PREVIEW_DAY } from "@/lib/calendar-preview";
import { badgeStatus, channelIcon, channelText } from "@/lib/post-labels";
import { channelName, connectionState } from "@/lib/social-channels";
import { cn } from "@/lib/utils";
import { agentsOfferedOn, agentsPlan } from "@/lib/workflow";
import { formatter, shortDay, zoneDay, type Zones } from "@/lib/zoned-time";
import { POST_TICKS, postDateRefusal, postGroup, tickOfChannel } from "@/shared";

/** What the calendar gives the planner beside the posts; an action it leaves out (no permission) isn't offered. */
export type PlannerActions = {
  perms: readonly string[];
  conns: Conns;
  onNewPost?: (day: string) => void;
  onAgents?: (day: string) => void;
  onOpenIdeas?: () => void;
  /** Reads the connections again. */
  onRetryConns?: () => void;
};

const FEW = 3;
/** The first few rows; all of them where that would hide only one. */
const few = <T,>(rows: readonly T[], all: boolean) => (all || rows.length <= FEW + 1 ? rows : rows.slice(0, FEW));
/** Moves focus to `el` when what had it went away with a closed window or its row. */
const focusIfLost = (el: () => HTMLElement | null) =>
  setTimeout(() => {
    const at = document.activeElement;
    if (!at || at === document.body || at.closest("[role=dialog][data-state=closed]")) el()?.focus();
  }, 50);
/** Says that a window with choices is open in a part of the planner. */
type Hold = (part: string, open: boolean) => void;
function useHold(hold: Hold, part: string, open: boolean) {
  useEffect(() => {
    hold(part, open);
    return () => hold(part, false);
  }, [hold, part, open]);
}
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
 * Failure modes: the ideas' and the connections' reads fail alone, with Try again. A month cut at 500 posts claims no gaps
 * from the last day it has (`cutFrom`). A day that is over offers no scheduling. A post landing on the day meanwhile
 * replaces this view, but not while a window or a post to copy is open here (`onHold`): that row then stays listed too.
 */
export function DayPlanner({ base, day, today, zones, channel, items, cutFrom, aside, list, monthEmpty, actions, more, onOpen, onPickDay, onHold, onLeave, boxRef, className }: {
  base: string;
  day: string;
  today: string;
  zones: Zones;
  /** The calendar's channel filter. */
  channel?: string;
  /** The month's posts, before the filters. */
  items: readonly ContentItem[];
  /** Not every post was read: the first day that may lack some, else null. */
  cutFrom: string | null;
  /** The day's posts that don't count as planned (rejected, cancelled). */
  aside: readonly ContentItem[];
  /** The calendar's list (open posts and the last 30 days), before the filters: the drafts, and more posts to copy. */
  list: readonly ContentItem[];
  /** Nothing is planned in the month on these channels. */
  monthEmpty: boolean;
  actions: PlannerActions;
  /** The view's own quiet button, under the week. */
  more?: ReactNode;
  onOpen: (id: string) => void;
  onPickDay: (day: string) => void;
  /** The day while a window with choices is open here, else null. */
  onHold: (day: string | null) => void;
  /** This goes away while keyboard focus is in it. */
  onLeave: () => void;
  /** The whole planner, to take that focus back. */
  boxRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
}) {
  const { perms, conns, onNewPost, onAgents, onOpenIdeas, onRetryConns } = actions;
  const zone = zones.brand;
  // Null once no whole hour is left: nothing can be scheduled on it any more.
  const late = newPostTime(day, new Date(), zone) === null;
  const [holding, setHolding] = useState<readonly string[]>([]);
  const hold = useCallback<Hold>((part, open) => setHolding((h) => (h.includes(part) === open ? h : open ? [...h, part] : h.filter((p) => p !== part))), []);
  const held = holding.length > 0;
  // When the last window closed: a planner that goes right after it takes the focus along that was on its way back.
  const releasedAt = useRef(0);
  useEffect(() => {
    if (!held) return;
    onHold(day);
    return () => {
      releasedAt.current = Date.now();
      onHold(null);
    };
  }, [held, day, onHold]);
  // Nor does the hour take an open window away.
  const over = late && !held;
  const on = channel ? channelName(channel) : null;
  const planned = useMemo(() => plannedPosts(items, channel), [items, channel]);
  const week = useMemo(() => weekPlan(planned, weekOf(day), zone), [planned, day, zone]);
  const landed = week.byDay.get(day) ?? [];
  const unsure = cutFrom !== null && day >= cutFrom;
  const elsewhere = useMemo(() => (channel ? plannedPosts(items).filter((p) => zoneDay(new Date(p.scheduledFor!), zone) === day).length : 0), [items, channel, day, zone]);
  const drafts = useMemo(() => draftsToDate(list, channel), [list, channel]);
  const all = useMemo(() => [...new Map([...items, ...list].map((p) => [p.id, p])).values()], [items, list]);
  const canCreate = perms.includes("content.create");
  const copies = useMemo(() => {
    if (!canCreate) return [];
    const taken = new Map<string, Set<unknown>>();
    for (const o of all) taken.set(postGroup(o), (taken.get(postGroup(o)) ?? new Set()).add(tickOfChannel(o.channel)));
    const free = (p: ContentItem) => POST_TICKS.some((t) => !taken.get(postGroup(p))!.has(t));
    return postsToCopy(all, (p) => canCopy(p) && free(p), channel);
  }, [all, canCreate, channel]);
  const ideasOn = useFeatureOn("scout-ideas");

  const leave = useRef(onLeave);
  leave.current = onLeave;
  useLayoutEffect(() => {
    const el = boxRef.current;
    return () => {
      if (el?.contains(document.activeElement) || Date.now() - releasedAt.current < 300) leave.current();
    };
  }, [boxRef]);
  const copyHead = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  return (
    <div ref={boxRef} id={PREVIEW_DAY} tabIndex={-1} role="group" aria-labelledby={titleId} data-day-planner className={cn("flex min-w-0 flex-col gap-6 rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={titleId} className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight">
            {inWords(day, { weekday: "long", day: "numeric", month: "long" })}
            {day === today && <StatusBadge quiet tone="muted">Today</StatusBadge>}
          </h3>
          <p role="status" className="text-sm font-medium">{landed.length ? `${itemCount(landed.length)} scheduled` : unsure ? "Not all posts of this month are loaded" : on ? `No ${on} posts scheduled` : "No posts scheduled"}</p>
          {/* Only while something is open here: else the day shows its post instead of this. */}
          <Titles posts={landed} onOpen={onOpen} />
          <Titles lead={`${asideText(aside)}: `} posts={aside} onOpen={onOpen} />
          {monthEmpty && cutFrom === null && <p className={NOTE}>Nothing planned this month</p>}
          {on && <p className={NOTE}>Showing {on} only.{elsewhere > 0 && ` ${itemCount(elsewhere)} on other channels this day.`}</p>}
          {over && <p className={NOTE}>{day < today ? "This day is over, so nothing can be scheduled on it." : "Today is almost over, so nothing more can be scheduled on it."} Pick another day to plan.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!over && onNewPost && <Button size="sm" onClick={() => onNewPost(day)}><CalendarPlus aria-hidden />New post on this day</Button>}
          {!over && onAgents && (!channel || agentsPlan(channel)) && agentsOfferedOn(day, today, zone) && <Button size="sm" variant="outline" onClick={() => onAgents(day)}><Sparkles aria-hidden />Generate with agents</Button>}
          {onOpenIdeas && <Button size="sm" variant="outline" onClick={onOpenIdeas}><Lightbulb aria-hidden />Explore ideas</Button>}
          {!over && copies.length > 0 && <Button size="sm" variant="outline" onClick={() => { copyHead.current?.scrollIntoView?.({ block: "nearest" }); copyHead.current?.focus(); }}><Copy aria-hidden />Repurpose a post</Button>}
        </div>
      </header>
      {/* The week first: in one column it comes right after the actions; from 800 px it is the side column. */}
      <div className="grid min-w-0 gap-6 @min-[800px]/cal:grid-cols-[minmax(0,1fr)_18.5rem] @min-[800px]/cal:items-start @min-[1160px]/cal:grid-cols-[minmax(0,1fr)_20rem]">
        <Week day={day} today={today} week={week} channel={channel} conns={conns} cutFrom={cutFrom} onPickDay={onPickDay} onRetryConns={onRetryConns} more={more} wide={over} />
        {!over && (
          <div className="flex min-w-0 flex-col gap-6">
            {ideasOn && <Ideas base={base} day={day} channel={channel} on={on} perms={perms} onOpen={onOpen} hold={hold} />}
            <Drafts base={base} day={day} drafts={drafts} cut={undatedCut(list)} on={on} perms={perms} onOpen={onOpen} hold={hold} />
            <Copies base={base} day={day} posts={copies} zone={zone} channel={channel} perms={perms} onOpen={onOpen} hold={hold} headRef={copyHead} />
          </div>
        )}
      </div>
    </div>
  );
}

/** The shortlisted ideas, a few until all are asked for, each planned in the Planner's own window. */
function Ideas({ base, day, channel, on, perms, onOpen, hold }: { base: string; day: string; channel?: string; on: string | null; perms: readonly string[]; onOpen: (id: string) => void; hold: Hold }) {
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
  useHold(hold, "ideas", !!dialog);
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
            {few(rows, all).map((o) => <ReadyIdea key={o.id} idea={o} plan={plan} variant="outline" className="py-2.5" />)}
          </ul>
          {few(rows, all).length < rows.length ? (
            <ShowAll n={total ?? rows.length} what="ideas" onShow={() => setAll(true)} />
          ) : (
            ideas.hasMore && <Button size="sm" variant="ghost" className="-ml-3 self-start" disabled={ideas.more === "loading"} onClick={() => void ideas.loadMore()}>{ideas.more === "loading" ? "Loading…" : "Load more ideas"}</Button>
          )}
          {ideas.more === "failed" && <p role="alert" className="text-xs text-destructive">Couldn&rsquo;t load more. Try again.</p>}
          {ideas.failed && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh. Showing the last update.</p>}
        </>
      )}
      {dialog}
    </section>
  );
}

const ShowAll = ({ n, what, onShow }: { /** Null: not known to be all. */ n: number | null; what: string; onShow: () => void }) => (
  <Button size="sm" variant="ghost" className="-ml-3 self-start" onClick={onShow}>{n === null ? `Show more ${what}` : `Show all ${n} ${what}`}</Button>
);

const OpenTitle = ({ item, onOpen }: { item: ContentItem; onOpen: (id: string) => void }) => (
  <button type="button" data-open-post={item.id} onClick={() => onOpen(item.id)} aria-label={`Open post: ${item.title}`} className="max-w-full rounded-sm text-left text-sm font-medium text-foreground break-words underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">{item.title}</button>
);

const Titles = ({ lead, posts, onOpen }: { lead?: string; posts: readonly ContentItem[]; onOpen: (id: string) => void }) =>
  posts.length > 0 && <p className={NOTE}>{lead}{posts.map((p, n) => <span key={p.id}>{n > 0 && ", "}<OpenTitle item={p} onOpen={onOpen} /></span>)}</p>;

function PostLine({ item, zone, onOpen }: { item: ContentItem; zone?: string; onOpen?: (id: string) => void }) {
  const Mark = channelIcon(item.channel);
  return (
    <div className="flex min-w-0 flex-1 basis-48 flex-col items-start gap-1">
      {onOpen ? (
        <OpenTitle item={item} onOpen={onOpen} />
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
function Drafts({ base, day, drafts, cut, on, perms, onOpen, hold }: { base: string; day: string; drafts: readonly ContentItem[]; /** There may be more than these. */ cut: boolean; on: string | null; perms: readonly string[]; onOpen: (id: string) => void; hold: Hold }) {
  const [all, setAll] = useState(false);
  // The post whose date window is open: its row stays, whatever the next read says.
  const [dating, setDating] = useState<ContentItem | null>(null);
  useHold(hold, "drafts", !!dating);
  const shown = few(drafts, all);
  const rows = dating && !shown.some((p) => p.id === dating.id) ? [...shown, dating] : shown;
  const id = useId();
  const head = useRef<HTMLHeadingElement>(null);
  // The row just dated leaves with the button focus went back to: focus then goes to the heading.
  const dated = useRef<string | null>(null);
  useEffect(() => {
    if (dated.current === null || drafts.some((p) => p.id === dated.current)) return;
    dated.current = null;
    const timer = focusIfLost(() => head.current);
    return () => clearTimeout(timer);
  }, [drafts]);
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h4 id={id} ref={head} tabIndex={-1} className={HEAD}>Drafts without a date{drafts.length ? ` (${drafts.length}${cut ? "+" : ""})` : ""}</h4>
      {!rows.length ? (
        <p className={NOTE}>{on ? `No ${on} drafts waiting for a date.` : "No drafts waiting for a date."}</p>
      ) : (
        <>
          <ul aria-labelledby={id} className={LIST}>
            {rows.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
                <PostLine item={p} onOpen={onOpen} />
                {!postDateRefusal(p.status, new Set(perms)) && (
                  <ChangeDateButton base={base} item={p} perms={perms} text="No date" day={day} onOpenChange={(o) => setDating(o ? p : null)} onSaved={() => (dated.current = p.id)} trigger={<Button size="sm" variant="outline" aria-label={`Set date: ${p.title}`}>Set date</Button>} />
                )}
              </li>
            ))}
          </ul>
          {shown.length < drafts.length && <ShowAll n={cut ? null : drafts.length} what="drafts" onShow={() => setAll(true)} />}
        </>
      )}
    </section>
  );
}

/** Posts to put on another channel with the editor's own Add channel, one open at a time. */
function Copies({ base, day, posts, zone, channel, perms, onOpen, hold, headRef }: { base: string; day: string; posts: readonly ContentItem[]; zone: string; channel?: string; perms: readonly string[]; onOpen: (id: string) => void; hold: Hold; headRef: React.RefObject<HTMLHeadingElement | null> }) {
  // The post being copied: its row stays, whatever the next read says.
  const [open, setOpen] = useState<ContentItem | null>(null);
  useHold(hold, "copies", !!open);
  // Its copy got a date: the row closes, with the button focus would go back to.
  const dated = useRef(false);
  useEffect(() => {
    if (open || !dated.current) return;
    dated.current = false;
    const timer = focusIfLost(() => headRef.current);
    return () => clearTimeout(timer);
  }, [open, headRef]);
  const rows = open && !posts.some((p) => p.id === open.id) ? [...posts, open] : posts;
  const id = useId();
  const made = () => {
    void fetchShared(`${base}/content`, true).catch(() => undefined);
    refetchShared(`${base}/content?`);
  };
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h4 id={id} ref={headRef} tabIndex={-1} className={HEAD}>Repurpose a post</h4>
      <p className={NOTE}>Copy a post that has gone by to another channel, with its own text. The copy has no date yet.</p>
      <ul aria-labelledby={id} className={LIST}>
        {rows.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <PostLine item={p} zone={zone} />
              <Button size="sm" variant="outline" aria-expanded={open?.id === p.id} aria-label={`Copy to another channel: ${p.title}`} onClick={() => setOpen(open?.id === p.id ? null : p)}>Copy to another channel</Button>
            </div>
            {open?.id === p.id && (
              <AlsoOnChannel
                url={`${base}/content/${encodeURIComponent(p.id)}`} item={open} waits={false} heading="h5" onMade={made} onOpen={onOpen} offer
                after={(copy) => (
                  <>
                    {!copy.differs && `It is under Drafts without a date${channel && !platformsOf(channel).includes(copy.tick) ? ` in the ${PLATFORM_LABEL[copy.tick]} calendar` : ""}. `}
                    <span className="mt-2 flex flex-wrap gap-2">
                      {!copy.differs && !postDateRefusal("AWAITING_APPROVAL", new Set(perms)) && (
                        <ChangeDateButton
                          base={base} item={{ id: copy.id, title: p.title, status: "AWAITING_APPROVAL", scheduledFor: null }} perms={perms} text="No date" day={day}
                          onSaved={() => { dated.current = true; setOpen(null); }}
                          trigger={<Button size="sm" variant="outline">Set its date</Button>}
                        />
                      )}
                      <Button id="ed-channels-made" size="sm" variant="ghost" onClick={() => onOpen(copy.id)}>Open it</Button>
                    </span>
                  </>
                )}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The week in real counts: each day (to pick), the days still free, and what each connected channel has. */
function Week({ day, today, week, channel, conns, cutFrom, onPickDay, onRetryConns, more, wide }: { day: string; today: string; week: WeekPlan; channel?: string; conns: Conns; cutFrom: string | null; onPickDay: (day: string) => void; onRetryConns?: () => void; more?: ReactNode; /** Alone on the row (a day that is over): the channels go beside the days. */ wide: boolean }) {
  const weekId = useId();
  const thatWeek = weekWords(week, today);
  const channelsId = useId();
  const channelsHead = useRef<HTMLHeadingElement>(null);
  const unsure = (d: string) => cutFrom !== null && d >= cutFrom;
  const cut = unsure(week.days[6]!.day);
  const free = week.days.filter((d) => d.day >= today && !d.count).map((d) => inWords(d.day, { weekday: "short" }));
  const accounts = conns && typeof conns === "object" ? conns : null;
  const rows = accounts
    ? platformsOf(channel).flatMap((k) => {
        const provider = platformProvider(k);
        const state = provider && connectionState([provider], accounts.list, accounts.names);
        return state && (state.kind === "connected" || state.kind === "reconnect") ? [{ k, broken: state.kind === "reconnect" ? state : null, count: countOn(week.posts, k, channel) }] : [];
      })
    : [];
  return (
    <aside aria-label="The week" className={cn("flex min-w-0 flex-col gap-4 rounded-card border border-card-line bg-card p-3 @min-[800px]/cal:gap-5 @min-[800px]/cal:p-4", !wide ? "@min-[800px]/cal:order-last" : conns === "hidden" ? "@min-[800px]/cal:col-span-full @min-[800px]/cal:max-w-md" : "@min-[800px]/cal:col-span-full @min-[800px]/cal:grid @min-[800px]/cal:grid-cols-2 @min-[800px]/cal:gap-x-10")}>
      <section aria-labelledby={weekId} className="flex flex-col gap-2 @min-[800px]/cal:gap-3">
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
                <span className="sr-only">{`${inWords(d.day, { weekday: "long", day: "numeric", month: "long" })}${d.day === today ? ", today" : ""}, ${unsure(d.day) && !d.count ? "not all posts loaded" : itemCount(d.count)}`}</span>
                <span aria-hidden className="text-muted-foreground">{inWords(d.day, { weekday: "short" })}</span>
                <span aria-hidden className={cn(d.day === today && "underline decoration-2 underline-offset-4")}>{Number(d.day.slice(8))}</span>
                <span aria-hidden className={d.count ? "font-semibold" : "text-muted-foreground"}>{d.count || (unsure(d.day) ? "?" : "–")}</span>
              </button>
            </li>
          ))}
        </ol>
        {(week.total > 0 || !cut) && <p className="text-sm tabular-nums">{week.total ? `${itemCount(week.total)} on ${itemCount(week.onDays, ["day", "days"])}${week.published ? `, ${week.published} published` : ""}` : `Nothing planned ${thatWeek}`}</p>}
        {cut ? <p className={NOTE}>Only the month&rsquo;s first 500 posts are counted.</p> : free.length > 0 && week.total > 0 && <p className={NOTE}>{free.length > FEW ? `${free.length} days still free` : `Nothing planned on ${listed(free)}`}</p>}
        {more}
      </section>
      {conns !== "hidden" && (
        <section aria-labelledby={channelsId} className="flex flex-col gap-2">
          <h4 id={channelsId} ref={channelsHead} tabIndex={-1} className={HEAD}>Connected channels</h4>
          {conns === null ? (
            <p role="status" className={NOTE}>Checking the channels…</p>
          ) : conns === "failed" ? (
            onRetryConns ? (
              // The button goes while they are read: focus waits on the heading.
              <LoadFailed what="the channels" onRetry={() => { channelsHead.current?.focus(); onRetryConns(); }} />
            ) : (
              <p className={NOTE}>Couldn&rsquo;t load the channels.</p>
            )
          ) : !rows.length ? (
            <p className={NOTE}>{channel ? `${channelName(channel)} isn’t connected.` : "No channel is connected yet."}</p>
          ) : (
            <ul aria-labelledby={channelsId} className="grid gap-x-6 @min-[600px]/cal:grid-cols-2 @min-[800px]/cal:grid-cols-1 @min-[800px]/cal:divide-y @min-[800px]/cal:divide-border">
              {rows.map(({ k, broken, count }) => {
                const Mark = channelIcon(platformFilter(k));
                return (
                  <li key={k} className="flex flex-wrap items-center gap-x-1.5 gap-y-1 py-1 text-sm @min-[800px]/cal:py-2">
                    <Mark aria-hidden className="size-4 shrink-0" />
                    <span>{PLATFORM_LABEL[k]}</span>
                    {broken && <StatusBadge quiet tone={broken.tone}><span className="sr-only">{broken.label}</span><span aria-hidden>Reconnect</span></StatusBadge>}
                    <span className={cn("ml-auto text-xs whitespace-nowrap tabular-nums", !count && "text-muted-foreground")}>{count ? itemCount(count) : cut ? "–" : "No posts"}</span>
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

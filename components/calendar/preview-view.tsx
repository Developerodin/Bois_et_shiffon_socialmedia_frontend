"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDown, CalendarClock, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Copy, Eye, ListChecks, PanelRightOpen, TriangleAlert } from "lucide-react";
import { DayPlanner, focusIfLost, type PlannerActions } from "@/components/calendar/day-planner";
import { PhoneLoading, previewGrid, PreviewLoading } from "@/components/calendar/calendar-skeletons";
import { guardedNavigate } from "@/components/context/unsaved";
import { useFeatureOn } from "@/components/shell/features";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { useReveal } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { LoadGate, statusText, type ContentItem } from "@/components/workspace/content-panels";
import { ChangeDateButton } from "@/components/workspace/post-date-field";
import { postPreviewHref } from "@/components/workspace/post-editor/editor-access";
import { mediaText, PhoneOutline, PostCanvas, previewAccount } from "@/components/workspace/post-preview/post-canvas";
import { formatOf, PREVIEWS } from "@/components/workspace/post-preview/registry";
import { publishBlockers, versionLabel, type PreviewResponse } from "@/components/workspace/post-preview/types";
import { usePostPreview, type PreviewLoad } from "@/components/workspace/post-preview/use-post-preview";
import { PostThumb } from "@/components/workspace/post-thumb";
import { useMonthPosts } from "@/components/workspace/use-month-posts";
import { activeFilterCount, type CalendarFilter } from "@/lib/calendar-filter";
import { asideText, dayWords, isMissed, isPlanned, undatedCut } from "@/lib/day-planner";
import { itemCount, newPostTime, shortTime } from "@/lib/calendar-month";
import { afterTab, alsoOnPosts, dayTabs, EMPTY_SELECTION, monthDays, monthOrder, nextWaiting, NO_DATE, openingDay, PREVIEW_DAY, queueOrder, resolvePreview, step, tabOf, withPreviewLink, type Kept, type PreviewLink, type PreviewSelection } from "@/lib/calendar-preview";
import { platformLabel } from "@/lib/platform-filter";
import { isStoryChannel, postCardDetails } from "@/lib/post-card";
import { badgeStatus, CHANNEL_LABEL, channelIcon } from "@/lib/post-labels";
import { bothTimes, formatter, shortDay, yourTime, zoneDay, type Zones } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";
import { postDateRefusal, type SpecChannel } from "@/shared";

/** How long the same post must stay selected before its preview is read and the address names it, so paging quickly does either once, not for each. */
const READ_AFTER_MS = 150;

/** The posts without a date in words, the rejected ones apart. */
const undatedCount = (posts: readonly ContentItem[]) => {
  const counted = posts.filter(isPlanned);
  const channels = dayTabs(counted).length;
  return [counted.length ? `${itemCount(counted.length)} on ${channels} ${channels === 1 ? "channel" : "channels"}` : "", asideText(posts)].filter(Boolean).join(", ");
};
const NO_PLANNER: PlannerActions = { perms: [], conns: "hidden" };
const NO_ITEMS: readonly ContentItem[] = [];

/** What changes when the post does: the month's poll brings it, and the preview is then read again. */
const revisionOf = (i: ContentItem) => [i.latest?.version, i.latest?.packageHash, i.latest?.check?.overall, i.latest?.review?.verdict, i.status, i.scheduledFor, i.publishIssue, i.wontGoOut, i.publishConnectionId, i.plannedBoardId].join("|");

/** A YYYY-MM-DD day in words ("Wed 16 Dec"), whatever the viewer's zone. */
const dayText = (day: string) => (day === NO_DATE ? "No date" : shortDay(`${day}T12:00:00Z`, "UTC"));
const weekday = (day: string) => formatter(undefined, { timeZone: "UTC", weekday: "short" }).format(new Date(`${day}T12:00:00Z`));

/**
 * The calendar's Preview: one day's posts, one at a time, as each platform shows them. The day's queue is the only
 * navigation (Previous and Next walk it, the channel tabs filter it); nothing here edits, approves or publishes: that is
 * the review panel's, which Open full review opens beside it. The rules are lib/calendar-preview.ts.
 *
 * While the review panel has a post open (`openId`), that post is the selected one: picking another goes through
 * `onOpen`, which asks about unsaved edits first, and the selection moves only once the panel has. A day without posts
 * has none to open, so picking one closes the panel (`onClose`), after the same question.
 *
 * A day with nothing planned shows DayPlanner instead of a post; its rejected posts are named and opened there. A draft
 * opened from it is on "No date", but the day being planned stays the choice, so closing the panel returns to it.
 *
 * Laid out by the room in the calendar's container (@container/cal), since the docked chat and the review panel take
 * from it: days, queue, post and details from 1160 px; from 800 px a narrower column of days and the details under the
 * post (what most people see); below that one column, the days as a strip and the queue folded behind "Post 2 of 6".
 * Ceiling: the month's read stops at 500 posts (said under the view); the way out is a read per week.
 */
export function PreviewView({ base, filter, me, month, zones, undated, list = undated, openId, onOpen, onItems, onClearFilters, newPost, todayPress, canApprove, link, onShown, onClose, onOtherMonth, planner = NO_PLANNER }: {
  base: string;
  filter: CalendarFilter;
  me: string | null;
  month: { y: number; m: number };
  zones: Zones;
  /** The list's posts without a date, after the filters. */
  undated: ContentItem[];
  /** The list's posts before the filters: "Also on" finds the ones a filter hides. */
  list?: readonly ContentItem[];
  openId: string | null;
  onOpen: (id: string) => void;
  onItems: (items: ContentItem[], from: string) => void;
  onClearFilters: () => void;
  /** The New post button, for the posts without a date when there are none. */
  newPost: ReactNode;
  /** How often the toolbar's Today was pressed: each press goes back to the day the month opens on. */
  todayPress: number;
  /** They may approve posts: offered the next one waiting. */
  canApprove: boolean;
  /** The day and post the address names; one it wasn't given by `onShown` (`own`) is shown. */
  link: PreviewLink & { own: boolean };
  /** What shows now, for the address. */
  onShown: (now: PreviewLink) => void;
  /** Closes the review panel. */
  onClose?: () => void;
  /** Shows a day of another month (the planner's week can reach into one). */
  onOtherMonth?: (day: string) => void;
  planner?: PlannerActions;
}) {
  const zone = zones.brand;
  const today = zoneDay(new Date(), zone);
  const days = useMemo(() => monthDays({ y: month.y, m: month.m }), [month.y, month.m]);
  const { data, byDay: dated, failed, reload } = useMonthPosts({ base, filter, me, month, zone, onItems });
  const byDay = new Map(dated).set(NO_DATE, undated);
  const several = useFeatureOn("multi-account");
  const linked: PreviewSelection = { ...EMPTY_SELECTION, day: link.day, id: link.show };
  const [chosen, setChosen] = useState<PreviewSelection>(linked);
  const [seenLink, setSeenLink] = useState(link);
  // An address that came while a post was open in the panel names what to show next: that post is about to go, so it
  // doesn't become the choice meanwhile (Forward from a post to an empty day).
  const [askedWith, setAskedWith] = useState<string | null>(null);
  const leaving = seenLink !== link ? (link.day && !link.own ? openId : null) : askedWith === openId ? askedWith : null;
  if (leaving !== askedWith) setAskedWith(leaving);
  if (seenLink !== link) setSeenLink(link);
  // Paging the months leaves the posts without a date, which are in none, for the month's own first day.
  const [seenDays, setSeenDays] = useState(days);
  if (seenDays !== days) setSeenDays(days);
  const current = seenLink !== link && link.day && !link.own ? linked : seenDays !== days && chosen.day === NO_DATE ? EMPTY_SELECTION : chosen;
  // A tab picked while the review panel is open, until the panel has moved to the post it leads to (or never, when the
  // person stays on unsaved edits).
  const [waiting, setWaiting] = useState<{ id: string; tab: string | null } | null>(null);
  const arrived = waiting !== null && waiting.id === openId;
  const sel = arrived ? { ...current, tab: waiting.tab } : current;
  const now = resolvePreview({ sel, byDay, days, today, openId, withTabs: !filter.channel });
  const ids = now.queue.map((p) => p.id);
  const plannedOn = (d: string) => (byDay.get(d) ?? []).filter(isPlanned);
  // The channel and one product are the planner's too; any other filter could hide posts of the day, so then it isn't called free.
  const picky = activeFilterCount(filter) > (planner.product ? 1 : 0);
  // A post without a date is open while an empty day is the choice: that day is still the one being planned.
  const planning = openId !== null && now.day === NO_DATE && !now.elsewhere && !picky && sel.day !== null && days.includes(sel.day) && !plannedOn(sel.day).length ? sel.day : null;
  // The day whose planner has a window with choices open: a post that lands on it meanwhile doesn't take the window away.
  const [held, setHeld] = useState<string | null>(null);
  // The same for the workspace under today's posts: it stays as it is, also once the last of them is gone or the hour is over.
  const [moreHeld, setMoreHeld] = useState<string | null>(null);
  const planDay = now.day && moreHeld !== now.day && now.day !== NO_DATE && !picky && (openId === null || now.elsewhere) && (!plannedOn(now.day).length || held === now.day) ? now.day : null;
  // Keep what shows as the choice, so a post that leaves the queue later hands over to its neighbour. An emptied day
  // keeps its last post: clearing the filters brings it back. Adjusted while rendering, as useJob does with its URL.
  // Not while the month changes: the posts are still the old month's then, and one on its edge would become the choice.
  const keep: PreviewSelection = now.elsewhere || !data || seenDays !== days || planning ? sel : leaving !== null ? (now.id !== null && now.id === sel.id ? { ...sel, order: ids } : sel) : { day: now.day, tab: now.tab, id: now.id ?? (now.day === sel.day ? sel.id : null), order: ids.length ? ids : sel.order };
  if (arrived) setWaiting(null);
  if (keep.day !== chosen.day || keep.tab !== chosen.tab || keep.id !== chosen.id || keep.order.join() !== chosen.order.join()) setChosen(keep);

  // The address follows what shows. Not while the panel shows a post that isn't here, nor while another address or the
  // panel's next post is on its way: then this runs again once they agree. A month without posts is named by its 1st.
  const query = useSearchParams().toString();
  const shownDay = data && !now.elsewhere ? (planning ?? now.day ?? days[0]) : null;
  const shownId = now.day && !planDay && !planning ? (leaving === null ? keep.id : now.id) : null;
  useEffect(() => {
    if (!shownDay) return;
    const timer = setTimeout(() => {
      const here = new URLSearchParams(window.location.search);
      if (here.toString() !== query || here.get("post") !== openId) return;
      if (withPreviewLink(query, { day: shownDay, show: shownId }) !== query) onShown({ day: shownDay, show: shownId });
    }, READ_AFTER_MS);
    return () => clearTimeout(timer);
  }, [shownDay, shownId, openId, query, onShown]);

  const item = planDay ? null : (now.queue.find((p) => p.id === now.id) ?? null);
  const go = (day: string, id: string | null, tab: string | null) => {
    if (id === null) return;
    if (openId === null || id === openId) return setChosen({ day, tab, id, order: [] });
    setWaiting({ id, tab });
    onOpen(id);
  };
  const pickDay = (day: string) => {
    if (day === now.day) return;
    const here = day === NO_DATE || days.includes(day);
    const first = day === NO_DATE || picky || plannedOn(day).length ? (queueOrder(byDay.get(day) ?? [])[0]?.id ?? null) : null;
    if (here && first) return go(day, first, null);
    const move = () => (here ? setChosen({ ...EMPTY_SELECTION, day }) : onOtherMonth?.(day));
    if (openId === null) return move();
    // Both at once: the panel never stays open beside a day its post isn't on, nor does the day move if they stay.
    if (onClose) guardedNavigate(() => {
      move();
      onClose();
    });
  };
  const pickPost = (id: string | null) => {
    if (now.day) go(now.day, id, now.tab);
  };
  const pickTab = (tab: string | null) => {
    const to = (tab ? now.all.filter((p) => tabOf(p.channel) === tab) : now.all).map((p) => p.id);
    if (now.day) go(now.day, afterTab(ids, now.id, to), tab);
  };

  const inMonth = useMemo(() => monthOrder(dated, days), [dated, days]);
  const dayOf = (p: ContentItem) => zoneDay(new Date(p.scheduledFor!), zone);
  // To a post of any day. What was pressed may go with the selection: keyboard focus then moves to the post, not nowhere.
  const jumped = useRef<string | null>(null);
  const postBox = useRef<HTMLElement>(null);
  const jump = (to: ContentItem) => {
    // Hidden here by a filter, or on the grid's edge in another month: the review panel shows it instead.
    if (![...inMonth, ...undated].some((p) => p.id === to.id)) return onOpen(to.id);
    const day = to.scheduledFor ? dayOf(to) : NO_DATE;
    jumped.current = to.id;
    go(day, to.id, day === now.day && tabOf(to.channel) === now.tab ? now.tab : null);
  };
  useEffect(() => {
    if (jumped.current === null || jumped.current !== now.id) return;
    jumped.current = null;
    if (!document.activeElement || document.activeElement === document.body) postBox.current?.focus();
  }, [now.id]);

  // Today, pressed in the toolbar. With the review panel open it moves there too, once this month's posts are known.
  const pressed = useRef(todayPress);
  useEffect(() => {
    if (pressed.current === todayPress) return;
    pressed.current = todayPress;
    if (openId === null) return setChosen(EMPTY_SELECTION);
    const day = data && days.includes(today) ? openingDay(days, (d) => byDay.get(d) ?? [], today) : null;
    if (day) pickDay(day);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a press
  }, [todayPress]);

  const [queueOpen, setQueueOpen] = useState(false);
  const tabsName = useId();
  const queueId = useId();
  // What was read here, and the next post read in advance: gone with the view.
  const [kept] = useState<Kept<PreviewLoad>>(() => new Map());
  const after = item ? now.queue[ids.indexOf(item.id) + 1] : undefined;
  const preview = usePostPreview({
    base,
    postId: item?.latest ? item.id : null,
    followAttempt: true,
    revision: item ? revisionOf(item) : "",
    delayMs: READ_AFTER_MS,
    kept,
    next: after?.latest ? { postId: after.id, revision: revisionOf(after) } : null,
  });
  const shown = preview.load.state === "ok" ? preview.load.data : null;
  const reveal = useReveal(!data);
  const revealPost = useReveal(preview.load.state === "loading");

  const at = now.id === null ? -1 : ids.indexOf(now.id);
  const place = at < 0 ? itemCount(ids.length) : `Post ${at + 1} of ${ids.length}`;
  const filtered = Object.keys(filter).length > 0;
  const hidden = now.day === NO_DATE ? filtered : picky;
  // A month cut at 500 posts lacks its last ones: from the last day read on, no day is known to be free.
  const cutFrom = useMemo(() => (data?.truncated ? data.items.reduce((last, p) => (p.scheduledFor && zoneDay(new Date(p.scheduledFor), zone) > last ? zoneDay(new Date(p.scheduledFor), zone) : last), "") : null), [data, zone]);
  // Today keeps its posts in view and has the rest of the workspace under them, while anything can still go on it.
  const moreToday = !!planner.onNewPost && openId === null && !planDay && !picky && !!now.day && (moreHeld === now.day || (now.day === today && plannedOn(today).length > 0 && newPostTime(today, new Date(), zone) !== null));
  const missed = !!item && isMissed(item, new Date());
  // Focus was in the planner when it left, for a post or another month's day, or on New date, which goes once the post is no
  // longer missed: it goes to what comes instead, once read.
  const refocus = useRef(false);
  const planBox = useRef<HTMLDivElement>(null);
  const ready = !!data;
  const leftPlanner = useCallback(() => void (refocus.current = true), []);
  useEffect(() => {
    if (!refocus.current || !ready) return;
    refocus.current = false;
    // After the closed window's own try to give it back (Radix, rememberFocus): what it goes back to went with the planner.
    setTimeout(() => focusIfLost(() => planBox.current ?? postBox.current), 10);
  }, [planDay, ready, moreToday, now.id, missed]);
  // The review panel closed over the planner: what opened it went when the post showed, so focus goes to the post's row as
  // it is now, else to the planner. Not when the person has moved on (the days, the chat).
  const lastOpen = useRef(openId);
  useEffect(() => {
    const was = lastOpen.current;
    lastOpen.current = openId;
    if (was === null || openId !== null) return;
    const timer = setTimeout(() => {
      const box = planBox.current;
      const at = document.activeElement;
      const lost = !at || at === document.body || at.id === "layout-menu" || at.closest("aside")?.querySelector("[data-peek-title]");
      if (box && lost) ([...box.querySelectorAll<HTMLElement>("[data-open-post]")].find((b) => b.dataset.openPost === was) ?? box).focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [openId]);
  const arrows = (
    <span className="flex shrink-0 items-center gap-1">
      <StepButton label="Previous post" to={at <= 0 ? null : step(ids, now.id, -1)} onStep={pickPost} icon={<ChevronLeft aria-hidden className="size-4" />} />
      <StepButton label="Next post" to={step(ids, now.id, 1)} onStep={pickPost} icon={<ChevronRight aria-hidden className="size-4" />} />
    </span>
  );
  // Above the post where the details are under it, in the details where those have their own column.
  const actions = item && openId === null && (
    <>
      <Button size="sm" onClick={() => onOpen(item.id)}>
        <PanelRightOpen aria-hidden />
        Open full review
      </Button>
      {item.latest && (
        <Button asChild size="sm" variant="outline">
          <Link href={postPreviewHref(item.id, shown?.version && !shown.version.latest ? shown.version.version : undefined)}>
            <Eye aria-hidden />
            Full preview
          </Link>
        </Button>
      )}
      {missed && !postDateRefusal(item.status, new Set(planner.perms)) && (
        <ChangeDateButton base={base} item={item} perms={planner.perms} text="" askNext onSaved={leftPlanner} trigger={<Button size="sm" variant="outline"><CalendarClock aria-hidden />New date</Button>} />
      )}
    </>
  );
  const waits = canApprove ? nextWaiting(inMonth, now.id, now.day, dayOf) : null;
  const reviewNext = waits && (
    <Button size="sm" variant={planDay ? "ghost" : "outline"} className={planDay ? "-ml-3 self-start" : undefined} onClick={() => jump(waits)}>
      <ListChecks aria-hidden />
      Review the next one waiting
    </Button>
  );
  const moreBox = useRef<HTMLDivElement>(null);
  const announced = (
    <span aria-live="polite" className="tabular-nums">
      {place}
      {item && <span className="sr-only">: {item.title}</span>}
    </span>
  );

  return (
    <LoadGate ready={!!data} failed={failed} what="this month" onRetry={reload} className="p-4" skeleton={<PreviewLoading />}>
      <div
        data-preview-view
        className={cn(previewGrid(openId !== null), reveal)}
      >
        <PickList
          label="Days"
          sideways
          fit
          value={now.day}
          onPick={pickDay}
          options={[...days.map((d) => ({ id: d })), ...(undated.length || now.day === NO_DATE ? [{ id: NO_DATE }] : [])]}
          className="flex gap-1 overflow-x-auto pb-1 @min-[800px]/cal:sticky @min-[800px]/cal:top-0 @min-[800px]/cal:row-span-3 @min-[800px]/cal:max-h-[max(14rem,calc(100dvh-var(--list-top,8rem)-1rem))] @min-[800px]/cal:flex-col @min-[800px]/cal:gap-0.5 @min-[800px]/cal:overflow-x-hidden @min-[800px]/cal:overflow-y-auto @min-[800px]/cal:pb-0"
          optionClassName="flex min-w-13 shrink-0 flex-col items-center px-2 py-1 text-xs aria-selected:shadow-[inset_0_-3px_var(--wave)] @min-[800px]/cal:min-h-8 @min-[800px]/cal:min-w-0 @min-[800px]/cal:flex-row @min-[800px]/cal:gap-1 @min-[800px]/cal:aria-selected:shadow-[inset_3px_0_var(--wave)] @min-[1160px]/cal:gap-2"
          render={(d) => {
            const posts = byDay.get(d) ?? [];
            const n = plannedOn(d).length;
            const aside = asideText(posts);
            // The column is narrow: what was rejected goes under it.
            if (d === NO_DATE) return <span className="flex flex-1 flex-col justify-center tabular-nums pointer-coarse:min-h-11 @max-[799px]/cal:whitespace-nowrap @min-[1160px]/cal:whitespace-nowrap"><span>No date &middot; {n}{undatedCut(list) && "+"}</span>{aside && <span><span className="sr-only">, </span>{aside}</span>}</span>;
            const unsure = cutFrom !== null && d >= cutFrom;
            return (
              <>
                <span className="sr-only">{`${dayText(d)}${d === today ? ", today" : ""}, ${unsure && !n ? "not all posts loaded" : itemCount(n)}${aside && `, ${aside}`}`}</span>
                <span aria-hidden className="@min-[800px]/cal:w-7 @min-[1160px]/cal:w-8">{weekday(d)}</span>
                <span aria-hidden className={cn("text-sm tabular-nums", n > 0 && "font-semibold text-foreground", d === today && "underline decoration-2 underline-offset-4")}>{Number(d.slice(8))}</span>
                <span aria-hidden className="tabular-nums @min-[800px]/cal:ml-auto">{n || (aside ? <><span className="@min-[800px]/cal:@max-[1159px]/cal:hidden">{aside}</span><span className="hidden @min-[800px]/cal:@max-[1159px]/cal:inline">–</span></> : unsure ? "?" : "–")}</span>
              </>
            );
          }}
        />
        {planDay ? (
          <DayPlanner
            base={base}
            day={planDay}
            today={today}
            zones={zones}
            channel={filter.channel}
            items={data?.items ?? NO_ITEMS}
            cutFrom={cutFrom}
            aside={now.all.filter((p) => !isPlanned(p))}
            list={list}
            actions={planner}
            more={reviewNext}
            onClearFilters={onClearFilters}
            onOpen={onOpen}
            onPickDay={pickDay}
            onHold={setHeld}
            onLeave={leftPlanner}
            boxRef={planBox}
            className="@min-[800px]/cal:col-[2/-1] @min-[800px]/cal:row-span-3"
          />
        ) : !now.day || !now.all.length ? (
          // In the middle of the room the post would take, not a line in its corner.
          <div className="flex min-h-[min(24rem,60dvh)] flex-col justify-center @min-[800px]/cal:col-[2/-1] @min-[800px]/cal:row-span-3 @min-[800px]/cal:min-h-[calc(100dvh-14rem)]">
            <EmptyState
              variant="bare"
              headingLevel="h3"
              icon={CalendarPlus}
              className="items-center text-center [&>div]:justify-center"
              title={now.day && now.day !== NO_DATE ? `No posts on ${dayText(now.day)}` : "No posts"}
              description={<span role="status">{hidden ? "No posts match these filters" : now.day === NO_DATE || !now.day ? "No posts without a date" : "Nothing is planned on this day any more"}</span>}
              action={<>{hidden ? <Button size="sm" variant="secondary" onClick={onClearFilters}>Clear filters</Button> : newPost}{reviewNext}</>}
            />
          </div>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 @min-[800px]/cal:col-[2/-1]">
              <h3 className="text-sm font-semibold">
                {dayText(now.day)}
                <span className="ml-2 font-normal text-muted-foreground tabular-nums">{now.day === NO_DATE ? undatedCount(now.all) : dayWords(now.all, new Date())}</span>
              </h3>
              {now.day !== NO_DATE && planner.onNewPost && newPostTime(now.day, new Date(), zone) !== null && (
                <Button size="sm" variant="ghost" className="-ml-3" onClick={() => planner.onNewPost!(now.day!)}>
                  <CalendarPlus aria-hidden />
                  Add a post
                </Button>
              )}
              {moreToday && (
                <Button size="sm" variant="ghost" className="-ml-3" onClick={() => { moreBox.current?.scrollIntoView?.({ block: "start" }); moreBox.current?.focus({ preventScroll: true }); }}>
                  <ArrowDown aria-hidden />
                  More for today
                </Button>
              )}
              {/* At the left, where the review panel over the calendar leaves it in reach. */}
              {reviewNext}
              {now.tabs.length > 0 && (
                <SegmentedRadios
                  label="Channel on this day"
                  name={tabsName}
                  size="sm"
                  scrollable
                  value={now.tab ?? ""}
                  onChange={(v) => pickTab(v || null)}
                  options={[{ value: "", label: "All", count: now.all.length }, ...now.tabs.map((t) => ({ value: t.key, label: CHANNEL_LABEL[t.key] ?? platformLabel(t.key), count: t.count, icon: channelIcon(now.all.find((p) => tabOf(p.channel) === t.key)!.channel) }))]}
                />
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-2 @min-[800px]/cal:sticky @min-[800px]/cal:top-0 @min-[800px]/cal:col-start-2 @min-[800px]/cal:row-span-2 @min-[1160px]/cal:row-span-1">
              {/* Narrow: the queue folds behind its place in it. */}
              <div className="flex items-center justify-between gap-2 @min-[800px]/cal:hidden">
                <Button size="sm" variant="outline" aria-expanded={queueOpen} aria-controls={queueId} onClick={() => setQueueOpen((o) => !o)}>
                  {announced}
                  <ChevronDown aria-hidden className={cn("transition-transform motion-reduce:transition-none", queueOpen && "rotate-180")} />
                </Button>
                {arrows}
              </div>
              <PickList
                id={queueId}
                label={now.day === NO_DATE ? "Posts with no date" : `Posts on ${dayText(now.day)}`}
                value={now.id}
                onPick={pickPost}
                options={ids.map((id) => ({ id }))}
                visible={queueOpen}
                fit
                className={cn("flex max-h-80 flex-col gap-1 overflow-y-auto @min-[800px]/cal:max-h-[max(14rem,calc(100dvh-var(--list-top,6rem)-1rem))]", !queueOpen && "@max-[799px]/cal:hidden")}
                optionClassName="flex items-start gap-2.5 px-2 py-2"
                render={(_id, n) => <QueueRow item={now.queue[n]} n={n + 1} zones={zones} />}
              />
            </div>
            <section ref={postBox} id={PREVIEW_DAY} tabIndex={-1} aria-label="Post preview" className="flex min-w-0 flex-col gap-3 rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium @max-[799px]/cal:hidden">
                  {announced}
                  {arrows}
                </span>
                {actions && <span className="flex flex-wrap gap-2 @min-[1160px]/cal:hidden">{actions}</span>}
              </div>
              {now.elsewhere ? (
                <p role="status" className="rounded-inset border border-border bg-muted px-4 py-3 text-sm">The post open in the review panel isn&rsquo;t in this list: it may be in another month, be hidden by a filter, or no longer exist. Pick a post here to see it in both.</p>
              ) : item && !item.latest ? (
                <NoDraft title={item.title} />
              ) : preview.load.state === "loading" ? (
                <PhoneLoading />
              ) : preview.load.state === "failed" ? (
                <LoadFailed what="the preview" message={preview.load.message} onRetry={preview.retry} />
              ) : item && shown ? (
                <div className={cn("flex min-w-0 flex-col gap-3", revealPost)}>
                  <PostCanvas key={item.id} phone device="mobile" className="sm:py-6" data={shown} view={shown.version ?? null} name={accountOf(shown, item, several)?.displayName ?? shown.brandName} failed={preview.failed} onFailed={preview.onFailed} nonce={preview.nonce} />
                  <PostNotes data={shown} />
                </div>
              ) : (
                <p role="status" className="text-sm text-muted-foreground">This post is no longer here.</p>
              )}
            </section>
            {/* The review panel says the same and more, so the details step aside for it. */}
            {item && openId === null && <PostDetails key={item.id} item={item} data={shown} zones={zones} actions={actions} also={alsoOnPosts([...(data?.items ?? []), ...list.filter((p) => !p.scheduledFor)], item)} onJump={jump} />}
          </>
        )}
        {data?.truncated && <p className="text-xs text-muted-foreground @min-[800px]/cal:col-span-full">Showing the first 500 posts of this range</p>}
      </div>
      {moreToday && (
        <div className="border-t border-border p-4 @max-[640px]/cal:p-2 @max-[640px]/cal:pt-4">
          <DayPlanner after base={base} day={now.day!} today={today} zones={zones} channel={filter.channel} items={data?.items ?? NO_ITEMS} cutFrom={cutFrom} aside={NO_ITEMS} list={list} actions={planner} onClearFilters={onClearFilters} onOpen={onOpen} onPickDay={pickDay} onHold={setMoreHeld} onLeave={leftPlanner} boxRef={moreBox} />
        </div>
      )}
    </LoadGate>
  );
}

/** Previous or Next. At an end (`to` null) it says so instead of turning `disabled`, which would drop keyboard focus mid-walk. */
function StepButton({ label, to, onStep, icon }: { label: string; to: string | null; onStep: (id: string) => void; icon: ReactNode }) {
  return (
    <Button size="sm" variant="outline" className="w-8 px-0 aria-disabled:cursor-default aria-disabled:opacity-50 pointer-coarse:w-11" aria-label={label} aria-disabled={to === null || undefined} onClick={() => to !== null && onStep(to)}>
      {icon}
    </Button>
  );
}

/**
 * A list to pick one of: one tab stop, Up and Down (`sideways`: Left and Right too), Home and End move and pick.
 * Focus stays on the list, so a pick the person takes back (unsaved edits) moves nothing. The picked option is kept in
 * view by scrolling the list alone, never the page.
 */
function PickList({ id, label, value, options, onPick, render, sideways = false, fit = false, visible, className, optionClassName }: {
  id?: string;
  label: string;
  value: string | null;
  options: readonly { id: string }[];
  onPick: (id: string) => void;
  render: (id: string, n: number) => ReactNode;
  sideways?: boolean;
  /** As a sticky column, or in a sticky box: sets --list-top, where it starts in the window with the page at its top, for a height that ends in it. */
  fit?: boolean;
  /** Changes when the list is unfolded, to bring the picked option into view then. */
  visible?: boolean;
  className?: string;
  optionClassName?: string;
}) {
  const own = useId();
  const list = useRef<HTMLUListElement>(null);
  const place = useCallback(() => {
    const el = list.current, box = el?.parentElement;
    if (!fit || !el || !box) return;
    const sticky = (e: Element) => getComputedStyle(e).position === "sticky";
    // Where it starts when nothing is scrolled: the grid's own top, or for a list in a sticky box, that of the post beside it.
    const top = sticky(el) ? box.getBoundingClientRect().top + (parseFloat(getComputedStyle(box).paddingTop) || 0) : sticky(box) ? box.nextElementSibling?.getBoundingClientRect().top : undefined;
    if (top !== undefined) el.style.setProperty("--list-top", `${Math.round(top + (el.closest("main")?.scrollTop ?? 0))}px`);
  }, [fit]);
  const reveal = useCallback(() => {
    const el = list.current;
    const picked = el?.querySelector("[aria-selected=true]");
    if (!el || !picked) return;
    const box = el.getBoundingClientRect(), o = picked.getBoundingClientRect();
    if (o.top < box.top || o.bottom > box.bottom) el.scrollTop += o.top + o.height / 2 - (box.top + box.height / 2);
    if (o.left < box.left || o.right > box.right) el.scrollLeft += o.left + o.width / 2 - (box.left + box.width / 2);
  }, []);
  useEffect(() => {
    place();
    reveal();
  }, [place, reveal, value, visible]);
  // Also when the room changes (the chat closes): a strip that turns into a column starts at its top. What is above or
  // beside it (a notice, a preview that loads) only moves where it starts: that alone never scrolls the list.
  useEffect(() => {
    if (!list.current || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(reveal), around = new ResizeObserver(place);
    ro.observe(list.current);
    const page = list.current.closest("[data-preview-view]")?.parentElement;
    if (page) around.observe(page);
    return () => {
      ro.disconnect();
      around.disconnect();
    };
  }, [reveal, place]);
  const onKeyDown = (e: KeyboardEvent) => {
    const on = options.map((o) => o.id);
    const at = value === null ? -1 : on.indexOf(value);
    let to: number;
    if (e.key === "ArrowDown" || (sideways && e.key === "ArrowRight")) to = at + 1;
    else if (e.key === "ArrowUp" || (sideways && e.key === "ArrowLeft")) to = Math.max(0, at - 1);
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = on.length - 1;
    else return;
    e.preventDefault();
    if (on[to] !== undefined && on[to] !== value) onPick(on[to]);
  };
  return (
    // relative: the options' sr-only text stays inside the scroller instead of widening the page.
    <ul ref={list} id={id} role="listbox" aria-label={label} tabIndex={0} aria-activedescendant={value !== null && options.some((o) => o.id === value) ? `${own}-${value}` : undefined} onKeyDown={onKeyDown} className={cn("group relative min-w-0 focus-visible:outline-none", className)}>
      {options.map((o, n) => (
        <li
          key={o.id}
          id={`${own}-${o.id}`}
          role="option"
          aria-selected={o.id === value}
          onClick={() => onPick(o.id)}
          className={cn(
            "rounded-inset",
            o.id === value ? "bg-background text-foreground ring-1 ring-inset ring-border group-focus-visible:ring-2 group-focus-visible:ring-ring" : "cursor-pointer text-muted-foreground hover:bg-background/60 hover:text-foreground",
            optionClassName,
          )}
        >
          {render(o.id, n)}
        </li>
      ))}
    </ul>
  );
}

function QueueRow({ item, n, zones }: { item: ContentItem; n: number; zones: Zones }) {
  const Icon = channelIcon(item.channel);
  const thumb = postCardDetails(item).thumb;
  const time = item.scheduledFor ? shortTime(item.scheduledFor, zones.brand) : null;
  const yours = item.scheduledFor && time ? yourTime(item.scheduledFor, zones) : null;
  return (
    <>
      <span aria-hidden className="w-5 shrink-0 pt-0.5 text-right text-xs text-muted-foreground tabular-nums">{n}</span>
      {thumb ? <PostThumb url={thumb} className="size-10 shrink-0 rounded bg-muted object-cover" /> : <span aria-hidden className="size-10 shrink-0 rounded bg-muted" />}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span title={item.title} className="line-clamp-2 text-sm font-medium break-words text-foreground">{item.title}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1 tabular-nums">
            <Icon aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">{CHANNEL_LABEL[item.channel] ?? item.channel}</span>
            {time ?? (item.scheduledFor ? "No time" : "No date")}
          </span>
          {yours && <span className="tabular-nums">{yours}</span>}
          <StatusBadge quiet status={badgeStatus(item)}>{statusText(item)}</StatusBadge>
        </span>
      </span>
    </>
  );
}

function NoDraft({ title }: { title: string }) {
  return (
    <div className="flex justify-center rounded-card border border-card-line bg-surface-canvas px-2 py-3 sm:px-6 sm:py-6">
      <PhoneOutline>
        <div className="flex min-h-80 flex-col items-center justify-center gap-2 p-6 text-center">
          <p className="text-sm font-semibold">No draft yet</p>
          <p className="text-sm break-words">{title}</p>
          <p className="text-sm text-muted-foreground">There is nothing to preview until its first draft is written.</p>
        </div>
      </PhoneOutline>
    </div>
  );
}

const CARRIED: Record<string, string> = { SCHEDULED: "the version that is scheduled", PUBLISHING: "the version that is going out", PENDING_VERIFY: "the version that may have gone out" };

const blockersOf = (data: PreviewResponse | null) => (data ? publishBlockers(data, data.version) : []);

/**
 * The account the post goes out from; null with several and none chosen yet, when naming one would be a guess. `several`
 * (flag `multi-account`): null too when its own account isn't listed, or its workflow gave it none, since another
 * account may have its own copy.
 */
const accountOf = (data: PreviewResponse | null, item: ContentItem, several: boolean) => {
  const own = data?.item.connectionId;
  if (!data || (several && (own ? !data.accounts.some((a) => a.id === own) : item.workflowId))) return null;
  return own || data.accounts.length === 1 ? previewAccount(data) : null;
};

/** Under the post: which version it is when that isn't the latest, and whether publishing is blocked (the reasons are in the details). */
function PostNotes({ data }: { data: PreviewResponse }) {
  const v = data.version;
  const carried = v && !v.latest ? data.attempts?.find((a) => a.version === v.version) : null;
  const blocked = blockersOf(data).length;
  return (
    <>
      {carried && <p className="text-sm text-muted-foreground">Showing v{v!.version}, {CARRIED[carried.status] ?? "the version that went out"}. v{data.versions[0]?.version} is the latest draft.</p>}
      {blocked > 0 && (
        <p className="flex items-center gap-2 text-sm font-medium text-warning-ink">
          <TriangleAlert aria-hidden className="size-4 shrink-0 text-warning" />
          Publishing blocked: {blocked} {blocked === 1 ? "reason" : "reasons"}
        </p>
      )}
    </>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

/** What the picture of the post doesn't say, in short: the rest is in the review panel. `data` null: not read (yet). */
function PostDetails({ item, data, zones, actions, also, onJump }: { item: ContentItem; data: PreviewResponse | null; zones: Zones; /** Shown here only where the details have their own column. */ actions: ReactNode; /** The posts made together with it and the idea's others: this month's and those without a date, also ones the filters hide (another month's aren't read here; the review panel lists them). */ also: ContentItem[]; onJump: (to: ContentItem) => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const view = data?.version ?? null;
  const entry = PREVIEWS[item.channel as SpecChannel];
  const account = accountOf(data, item, useFeatureOn("multi-account"));
  const blockers = blockersOf(data);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Text copied");
    } catch {
      setCopied("Couldn't copy: select the text and copy it instead");
    }
  }
  return (
    <aside aria-label="Post details" className="flex min-w-0 flex-col gap-4 rounded-card border border-card-line bg-card p-4 @min-[800px]/cal:col-start-3 @min-[1160px]/cal:col-start-4">
      <h4 className="text-sm font-semibold break-words">{item.title}</h4>
      <div className="hidden flex-wrap gap-2 @min-[1160px]/cal:flex">{actions}</div>
      <dl className="flex flex-col gap-3">
        {blockers.length > 0 && (
          <Detail term="Publishing blocked">
            <ul className="list-disc pl-4">
              {blockers.map((b) => <li key={b.code + b.message}>{b.message}</li>)}
            </ul>
          </Detail>
        )}
        {account && <Detail term="Account">{account.displayName}</Detail>}
        <Detail term="Channel">{entry ? `${entry.platform} · ${formatOf(entry, view)}` : CHANNEL_LABEL[item.channel] ?? item.channel}</Detail>
        <Detail term="Status"><StatusBadge quiet status={badgeStatus(item)}>{statusText(item)}</StatusBadge></Detail>
        {data && <Detail term="Approval">{versionLabel(view, false, data.versions).text}</Detail>}
        {item.scheduledFor && <Detail term="Planned for">{bothTimes(item.scheduledFor, zones, "full")} ({zones.brand})</Detail>}
        {/* A story posts its frames only: no text. */}
        {view && !isStoryChannel(item.channel) && (
          <Detail term="Text">
            <span className="whitespace-pre-wrap">{view.text || "No text"}</span>
            {view.text && (
              <span className="mt-2 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => void copy(view.text)}>
                  <Copy aria-hidden />
                  Copy text
                </Button>
                <span role="status" className="text-xs text-muted-foreground">{copied}</span>
              </span>
            )}
          </Detail>
        )}
        {view && <Detail term="Media">{mediaText(view)}</Detail>}
        {item.opportunity && <Detail term="Idea">{item.opportunity.title}</Detail>}
        {also.length > 0 && (
          <Detail term="Also on">
            <span className="mt-1 flex flex-wrap gap-2">
              {also.map((p) => {
                const Icon = channelIcon(p.channel);
                const day = p.scheduledFor ? zoneDay(new Date(p.scheduledFor), zones.brand) : NO_DATE;
                return (
                  <Button key={p.id} size="sm" variant="outline" onClick={() => onJump(p)}>
                    <Icon aria-hidden />
                    {CHANNEL_LABEL[p.channel] ?? p.channel}
                    {/* Another day's says which: pressing it changes the day. */}
                    {!(item.scheduledFor && zoneDay(new Date(item.scheduledFor), zones.brand) === day) && <span className="font-normal text-muted-foreground">{dayText(day)}</span>}
                    <span className="sr-only">: {p.title}</span>
                  </Button>
                );
              })}
            </span>
          </Detail>
        )}
      </dl>
    </aside>
  );
}

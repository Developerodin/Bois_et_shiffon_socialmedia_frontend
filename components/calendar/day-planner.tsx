"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { Bookmark, CalendarPlus, ChevronDown, Copy, FileText, Lightbulb, Sparkles } from "lucide-react";
import { shortlistedText } from "@/components/agents/drawer/idea-actions";
import { usePlanPost } from "@/components/agents/drawer/plan-post-dialog";
import { thumbUrl } from "@/components/products/api";
import { errorMessage, request } from "@/components/settings/api";
import { ListSkeleton } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import type { Conns } from "@/components/social/channel-connection";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { StatusBadge } from "@/components/ui/status-badge";
import { toast } from "@/components/ui/toast";
import type { PickedProduct } from "@/components/workflow/product-picker";
import { statusText, type ContentItem, type Opportunity } from "@/components/workspace/content-panels";
import { summaryUrl } from "@/components/workspace/page-reads";
import { ChangeDateButton } from "@/components/workspace/post-date-field";
import { AlsoOnChannel, canCopy } from "@/components/workspace/post-editor/also-on-channel";
import { PostThumb } from "@/components/workspace/post-thumb";
import { useIdeasPages } from "@/components/workspace/use-ideas-pages";
import { fetchShared, JOB_INTERVALS, refetchShared, useJob } from "@/components/workspace/use-job";
import { itemCount, newPostTime, shortTime } from "@/lib/calendar-month";
import { NO_DATE, PREVIEW_DAY } from "@/lib/calendar-preview";
import { asideText, channelPlans, comingPosts, coversDay, draftsToDate, goneBy, isMissed, openCut, plannedPosts, platformsOf, postsToCopy, undatedCut } from "@/lib/day-planner";
import { cleanIdeasFilter, type IdeasFilter, type IdeasVisit } from "@/lib/ideas-filter";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { postCardDetails, productLabel } from "@/lib/post-card";
import { badgeStatus, CHANNEL_LABEL, channelIcon, channelText } from "@/lib/post-labels";
import { channelName, CONNECTIONS_PAGE, rowDisconnected, type ChannelState, type ChannelSummary } from "@/lib/social-channels";
import { cn } from "@/lib/utils";
import { agentsOfferedOn, agentsPlan } from "@/lib/workflow";
import { formatter, shortDay, zoneDay, type Zones } from "@/lib/zoned-time";
import { IDEAS_PAGE_SIZE, ideaPlannable, POST_TICKS, postDateRefusal, postGroup, productName, safeHttpUrl, tickOfChannel, type IdeaRowView } from "@/shared";

/** `unnamed`: its name isn't known (yet), and the title says so instead. */
export type CalendarProduct = PickedProduct & { unnamed?: true };
/** What the calendar gives the planner beside the posts; an action it leaves out (no permission) isn't offered. */
export type PlannerActions = {
  perms: readonly string[];
  conns: Conns;
  /** Each of the calendar's channel pills as it stands (channelStates); null while that isn't known, or isn't this person's to see. */
  channels?: readonly ChannelState[] | null;
  /** The calendar's product filter, when it is one product. */
  product?: CalendarProduct;
  /** `channel`: one channel's Plan, instead of the calendar's own filter. */
  onNewPost?: (day: string, channel?: string) => void;
  onAgents?: (day: string, channel?: string) => void;
  /** Scout's ideas, filtered as the calendar is for that visit. */
  onOpenIdeas?: (visit: IdeasVisit) => void;
  /** Reads the connections again. */
  onRetryConns?: () => void;
};

const ROWS = 10;
/** A channel's posts in words, also where its name already says what they are: "Instagram posts", "Facebook stories". */
const postsOf = (name: string) => (/ (post|carousel|reel)$/i.test(name) ? `${name}s` : / story$/.test(name) ? name.replace(/y$/, "ies") : `${name} posts`);
/** Moves focus to `el` when what had it went away with a closed window or its row. */
export const focusIfLost = (el: () => HTMLElement | null | undefined) =>
  setTimeout(() => {
    const at = document.activeElement;
    if (!at || at === document.body || at.closest("[role=dialog][data-state=closed]")) el()?.focus();
  }, 50);
const HEAD = "text-sm font-semibold focus-visible:outline-none";
const NOTE = "text-sm text-muted-foreground";
const LINK = "rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const inWords = (day: string, options: Intl.DateTimeFormatOptions) => formatter(undefined, { timeZone: "UTC", ...options }).format(new Date(`${day}T12:00:00Z`));
const pickSummary = (d: { channels: ChannelSummary[] }) => d.channels;

type IdeaRow = Opportunity & Partial<Pick<IdeaRowView, "windowStartsAt" | "windowEndsAt">>;
type IdeasList = ReturnType<typeof useIdeasPages<IdeaRow>>;
type Ideas = { short: IdeasList; review: IdeasList };
type Entry = { id: string; kind: "idea"; idea: IdeaRow } | { id: string; kind: "draft" | "copy"; post: ContentItem };
type Tab = "" | Entry["kind"];
const TAB_LABEL: Record<Tab, string> = { "": "All", idea: "Ideas", draft: "Drafts", copy: "Repurpose" };

type Props = {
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
  /** The calendar's list (open posts and the last 30 days), before the filters: the drafts, what is next, and more posts to copy. */
  list: readonly ContentItem[];
  actions: PlannerActions;
  /** The view's own quiet button, under what is next. */
  more?: ReactNode;
  onClearFilters: () => void;
  onOpen: (id: string) => void;
  onPickDay: (day: string) => void;
  /** The day while a window with choices is open here, else null. */
  onHold: (day: string | null) => void;
  /** This goes away while keyboard focus is in it. */
  onLeave: () => void;
  /** The whole planner, to take that focus back. */
  boxRef: React.RefObject<HTMLDivElement | null>;
  /** Today has posts, shown above this: only what comes next and what else can go on it. */
  after?: boolean;
  className?: string;
};

/**
 * A day without posts in the calendar's Preview, as the place to plan it: the day's facts in one line, the ways to fill it,
 * one list of everything that can go on it (shortlisted ideas, drafts, posts to copy, new ideas to decide on), and beside
 * it each channel with its account and what is planned next. Every action opens a window or list the app already has. The
 * channel filter and one product apply to all of it; the other filters never reach here (preview-view.tsx).
 *
 * A day that is over offers no scheduling: it shows what was published and missed, then what comes next.
 *
 * Failure modes: the ideas', the connections' and the summary's reads fail alone. A month cut at 500 posts doesn't call the
 * day free from `cutFrom` on; the list's 200 open posts make later counts "at least" (openCut). A post landing on the day
 * meanwhile replaces this view, but not while a window or a post to copy is open here (`onHold`): that row then stays too.
 * Nor does midnight, which makes today a past day: the change waits for that window to close.
 */
export function DayPlanner(props: Props) {
  const { day, onHold, onLeave, boxRef } = props;
  const withIdeas = useFeatureOn("scout-ideas") && day >= props.today;
  const [held, setHeld] = useState(false);
  const hold = useCallback((d: string | null) => {
    setHeld(d !== null);
    onHold(d);
  }, [onHold]);
  const [shown, setShown] = useState({ day, withIdeas });
  if (shown.day !== day || (!held && shown.withIdeas !== withIdeas)) setShown({ day, withIdeas });
  const all: Props = {
    ...props,
    onHold: hold,
    onLeave: () => {
      onLeave();
      // Only swapped for the other kind here: the focus stays in the planner.
      focusIfLost(() => boxRef.current);
    },
  };
  return shown.withIdeas ? <WithIdeas {...all} /> : <Workspace {...all} ideas={null} />;
}

/** The two lists of ideas, read only while they show: the shortlisted ones, and those to decide on as Scout's panel orders them. */
function WithIdeas(props: Props) {
  const { base, channel, actions: { perms, product } } = props;
  const productId = product?.id;
  const [short, review] = useMemo<IdeasFilter[]>(() => {
    const on = { platforms: channel ? platformsOf(channel) : [], ...(productId ? { product: productId } : {}) };
    return [{ status: "shortlisted", ...on }, { status: "review", sort: "fit", ...on }];
  }, [channel, productId]);
  const watch = perms.includes("agents.read");
  const ideas = { short: useIdeasPages<IdeaRow>(base, short!, watch, JOB_INTERVALS.agentWatch), review: useIdeasPages<IdeaRow>(base, review!, watch, JOB_INTERVALS.agentWatch) };
  return <Workspace {...props} ideas={ideas} />;
}

const left = (l: IdeasList) => (l.total === null ? null : Math.max(0, l.total - l.hiddenCount));

function Workspace({ base, day, today, zones, channel, items, cutFrom, aside, list, actions, more, onClearFilters, onOpen, onPickDay, onHold, onLeave, boxRef, after = false, className, ideas }: Props & { ideas: Ideas | null }) {
  const { perms, conns, channels, product, onNewPost, onAgents, onOpenIdeas, onRetryConns } = actions;
  const zone = zones.brand;
  const now = new Date();
  // Null once no whole hour is left: nothing can be scheduled on it any more.
  const late = newPostTime(day, now, zone) === null;
  const [holding, setHolding] = useState(false);
  // When the last window closed: a planner that goes right after it takes the focus along that was on its way back.
  const releasedAt = useRef(0);
  useEffect(() => {
    if (!holding) return;
    onHold(day);
    return () => {
      releasedAt.current = Date.now();
      onHold(null);
    };
  }, [holding, day, onHold]);
  // Whether the day is over changes only while no window is open: neither the hour nor the window itself takes one away.
  const [over, setOver] = useState(late);
  if (!holding && over !== late) setOver(late);
  const on = [channel && channelName(channel), product && (product.unnamed ? "one product" : productName(product.title))].filter(Boolean).join(", ");
  const dayPosts = (of?: string) => plannedPosts(items, of).filter((p) => zoneDay(new Date(p.scheduledFor!), zone) === day);
  const landed = dayPosts(channel);
  const elsewhere = channel ? dayPosts().length - landed.length : 0;
  const unsure = cutFrom !== null && day >= cutFrom;
  const all = useMemo(() => [...new Map([...items, ...list].map((p) => [p.id, p])).values()], [items, list]);
  // Minutes don't matter here: worked out again whenever the posts are read.
  const { coming, gone } = useMemo(() => ({ coming: comingPosts(all, new Date(), channel), gone: goneBy(all, new Date(), channel, { day, zone }) }), [all, channel, day, zone]);
  // One list per read: the focus after Set date waits on it (PlanList).
  const drafts = useMemo(() => draftsToDate(list, channel), [list, channel]);
  const canCreate = perms.includes("content.create");
  const canManage = perms.includes("integrations.manage");
  const agentsHere = onAgents && agentsOfferedOn(day, today, zone) ? onAgents : undefined;

  const leave = useRef(onLeave);
  leave.current = onLeave;
  useLayoutEffect(() => {
    const el = boxRef.current;
    return () => {
      if (el?.contains(document.activeElement) || Date.now() - releasedAt.current < 300) leave.current();
    };
  }, [boxRef]);
  const [tab, setTab] = useState<Tab>("");
  const copies = useMemo(() => {
    if (!canCreate) return [];
    const taken = new Map<string, Set<unknown>>();
    for (const o of all) taken.set(postGroup(o), (taken.get(postGroup(o)) ?? new Set()).add(tickOfChannel(o.channel)));
    const free = (p: ContentItem) => POST_TICKS.some((t) => !taken.get(postGroup(p))!.has(t));
    return postsToCopy(all, (p) => canCopy(p) && free(p), channel);
  }, [all, canCreate, channel]);
  const planHead = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const shortlisted = ideas && left(ideas.short);
  const toReview = ideas && left(ideas.review);
  // The panel opens on what the button names, for this visit: the person's own filter there stays as it was.
  const explore = () => onOpenIdeas?.({
    filter: { ...cleanIdeasFilter({ status: shortlisted ? "shortlisted" : "open", platforms: channel ? platformsOf(channel) : [] }, "panel"), ...(product ? { product: product.id } : {}) },
    productName: product && (product.unnamed ? "Chosen product" : productName(product.title)),
  });
  const connected = channels?.filter((c) => c.kind === "connected").length;
  const facts: ReactNode[] = [
    ...(after ? [] : [<span key="day" role="status" className="font-medium text-foreground">{landed.length ? `${itemCount(landed.length)} scheduled` : unsure ? "Not all posts of this month are loaded" : over ? "No posts on this day" : `No ${channel ? postsOf(channelName(channel)) : "posts"} scheduled`}</span>]),
    ...(over ? [day < today ? "This day is over" : "Today is almost over, so nothing more can be scheduled on it"] : []),
    ...(over && cutFrom === null && !plannedPosts(items, channel).length ? ["Nothing planned this month"] : []),
    ...(!over && shortlisted !== null ? [itemCount(shortlisted, ["shortlisted idea", "shortlisted ideas"])] : []),
    ...(!over && toReview !== null ? [`${toReview} to review`] : []),
    ...(channels && !channel ? [`${connected} of ${channels.length} channels connected`] : []),
    ...(elsewhere > 0 ? [`${itemCount(elsewhere)} on other channels this day`] : []),
  ];
  const next = <NextUp coming={day > today ? coming.filter((p) => zoneDay(new Date(p.scheduledFor!), zone) > day) : coming} cut={openCut(list)} zone={zone} today={today} wide={over} onOpen={onOpen} onPickDay={onPickDay} more={more} />;

  // Said to the calendar's own toolbar, which hides its copy of a button that is here (group-has in content-panels.tsx).
  const own = (what: "new" | "agents") => (after ? {} : { "data-own": what });

  return (
    <div ref={boxRef} id={after ? undefined : PREVIEW_DAY} tabIndex={-1} role="group" aria-labelledby={titleId} data-day-planner className={cn("flex min-w-0 flex-col gap-5 rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <header className="flex flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={titleId} className="flex flex-wrap items-center gap-2 text-feature">
            {after ? "More for today" : inWords(day, { weekday: "long", day: "numeric", month: "long" })}
            {!after && day === today && <StatusBadge quiet tone="muted">Today</StatusBadge>}
          </h3>
          <p className={cn(NOTE, "flex flex-wrap gap-x-2 gap-y-0.5 tabular-nums")}>
            {facts.map((f, n) => <span key={n} className="flex gap-2">{f}{n < facts.length - 1 && <span aria-hidden>&middot;</span>}</span>)}
          </p>
          {/* Only while something is open here: else the day shows its post instead of this. */}
          {!after && <Titles posts={landed} onOpen={onOpen} />}
          {!after && <Titles lead={`${asideText(aside)}: `} posts={aside} onOpen={onOpen} />}
          {on && <p className={NOTE}>Showing {on} only. <button type="button" onClick={onClearFilters} className={cn(LINK, "font-medium text-foreground underline")}>Show everything</button></p>}
        </div>
        {!over && (
          <div className="flex flex-wrap items-center gap-2 @max-[1159px]/cal:[&_[data-plain]_svg]:hidden">
            {agentsHere && (!channel || agentsPlan(channel)) && <Button {...own("agents")} size="sm" onClick={() => agentsHere(day)}><Sparkles aria-hidden className="text-[color-mix(in_srgb,var(--wave)_45%,white)]" />Generate content with agents</Button>}
            {onNewPost && <Button {...own("new")} size="sm" variant={agentsHere && (!channel || agentsPlan(channel)) ? "outline" : "default"} onClick={() => onNewPost(day)}><CalendarPlus aria-hidden />Create a post</Button>}
            {onOpenIdeas && <Button size="sm" variant="outline" data-plain onClick={explore}><Lightbulb aria-hidden />{shortlisted ? "Explore shortlisted ideas" : "Explore ideas"}</Button>}
            {copies.length > 0 && <Button size="sm" variant="outline" data-plain onClick={() => { setTab("copy"); planHead.current?.scrollIntoView?.({ block: "nearest" }); planHead.current?.focus(); }}><Copy aria-hidden />Repurpose content</Button>}
          </div>
        )}
      </header>
      {/* The floating chat button (--assistant-fab-w while it shows) keeps a gutter of its own, so it never lies on a row's action. */}
      <div className="grid min-w-0 gap-6 @min-[800px]/cal:mr-[max(0px,calc(var(--assistant-fab-w,0px)-2.5rem))] @min-[800px]/cal:grid-cols-[minmax(0,1fr)_16rem] @min-[800px]/cal:items-start @min-[800px]/cal:gap-5 @min-[1160px]/cal:grid-cols-[minmax(0,1fr)_20rem] @min-[1160px]/cal:gap-8">
        {over ? (
          <div className="flex min-w-0 flex-col gap-6">
            <Gone posts={gone} now={now} base={base} perms={perms} zone={zone} onOpen={onOpen} hold={setHolding} />
            {next}
          </div>
        ) : (
          <PlanList key={`${day} ${channel} ${product?.id}`} base={base} day={day} zone={zone} channel={channel} perms={perms} ideas={ideas} drafts={drafts} draftsCut={undatedCut(list)} copies={copies} tab={tab} onTab={setTab} headRef={planHead} onOpen={onOpen} hold={setHolding} />
        )}
        <aside aria-label="Channels and what is next" className="flex min-w-0 flex-col gap-5 rounded-card border border-border bg-card p-3 @min-[1160px]/cal:p-4">
          {!over && day === today && next}
          <Channels base={base} day={day} today={today} zone={zone} channel={channel} whole={!product} channels={channels ?? null} conns={conns} coming={coming} cut={openCut(list)} canManage={canManage} onNewPost={over ? undefined : onNewPost} onAgents={over ? undefined : agentsHere} onRetryConns={onRetryConns} />
          {!over && day !== today && next}
        </aside>
      </div>
    </div>
  );
}

const Titles = ({ lead, posts, onOpen }: { lead?: string; posts: readonly ContentItem[]; onOpen: (id: string) => void }) =>
  posts.length > 0 && <p className={NOTE}>{lead}{posts.map((p, n) => <span key={p.id}>{n > 0 && ", "}<OpenTitle item={p} onOpen={onOpen} /></span>)}</p>;

const OpenTitle = ({ item, onOpen, className }: { item: ContentItem; onOpen: (id: string) => void; className?: string }) => (
  <button type="button" data-open-post={item.id} onClick={() => onOpen(item.id)} aria-label={`Open post: ${item.title}`} className={cn(LINK, "max-w-full text-left text-sm font-medium text-foreground break-words", className)}>{item.title}</button>
);

const Channel = ({ channel, text }: { channel: string; text: string }) => {
  const Mark = channelIcon(channel);
  return <span className="inline-flex items-center gap-1 whitespace-nowrap"><Mark aria-hidden className="size-3.5 shrink-0" />{text}</span>;
};
/** One of an idea's several channels: beside the chat only its mark and format ("Carousel"), so they keep to one line. */
const IdeaChannel = ({ channel }: { channel: string }) => {
  const Mark = channelIcon(channel);
  const text = CHANNEL_LABEL[channel] ?? channel;
  const format = text.split(" ")[1];
  return (
    <span title={text} className="inline-flex items-center gap-1 whitespace-nowrap">
      <Mark aria-hidden className="size-3.5 shrink-0" />
      <span className="@min-[800px]/cal:@max-[1159px]/cal:sr-only">{text}</span>
      {format && <span aria-hidden className="hidden first-letter:uppercase @min-[800px]/cal:@max-[1159px]/cal:inline-block">{format}</span>}
    </span>
  );
};

/** One line of any of the lists: a picture (or what kind it is), the title, why, the marks, and what can be done with it. */
function Row({ picture, icon: Icon, title, why, meta, action, children }: { picture: ReactNode; icon: ComponentType<{ className?: string }>; title: ReactNode; why?: string | null; meta: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex items-center gap-3 @max-[799px]/cal:flex-wrap">
        <span aria-hidden className="flex size-12 shrink-0 items-center justify-center self-start overflow-hidden rounded-inset bg-muted text-muted-foreground">{picture ?? <Icon className="size-5" />}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {title}
          {why && <p title={why} className="line-clamp-1 text-xs text-muted-foreground">{why}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-muted-foreground">{meta}</div>
        </div>
        {/* Narrow: under the text, out from under the floating chat button. */}
        {action && <div className="flex shrink-0 items-center gap-1 @max-[799px]/cal:basis-full @max-[799px]/cal:flex-row-reverse @max-[799px]/cal:justify-end @max-[799px]/cal:pl-15">{action}</div>}
      </div>
      {children}
    </li>
  );
}

const PICTURE = "size-full object-cover";
const postPicture = (p: ContentItem) => {
  const url = postCardDetails(p).thumb;
  return url && <PostThumb url={url} className={PICTURE} />;
};
const productPicture = (url: string | null | undefined) => {
  const safe = url ? safeHttpUrl(url) : null;
  // eslint-disable-next-line @next/next/no-img-element -- feed images on any host, as the products' own Thumb
  return safe && <img src={thumbUrl(safe.href, 96)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={PICTURE} />;
};

const PostMeta = ({ item, when }: { item: ContentItem; when?: ReactNode }) => (
  <>
    <Channel channel={item.channel} text={channelText(item)} />
    {when && <span className="whitespace-nowrap tabular-nums">{when}</span>}
    <StatusBadge quiet status={badgeStatus(item)}>{statusText(item)}</StatusBadge>
    {productLabel(item.products) && <span className="max-w-full truncate @max-[1159px]/cal:hidden">{productLabel(item.products)}</span>}
  </>
);

/**
 * The ideas whose stored window holds the day come first within each page read, so reading more never moves what is above.
 * Those a workflow holds can't be planned here: after the others of their page.
 */
const byWindow = (rows: readonly IdeaRow[], day: string, zone: string) =>
  rows.map((o, n) => ({ o, page: Math.floor(n / IDEAS_PAGE_SIZE), held: Number(!!o.inWorkflow), out: Number(!coversDay(o, day, zone)) })).sort((a, b) => a.page - b.page || a.held - b.held || a.out - b.out).map((x) => x.o);

/**
 * "Plan this day": what can go on it, in one list, the nearest first (shortlisted ideas, drafts, posts that are out, new
 * ideas as Scout ranks them, posts still to come to copy; then the ideas read with Show more). Shows a few and more in place.
 */
function PlanList({ base, day, zone, channel, perms, ideas, drafts, draftsCut, copies, tab, onTab, headRef, onOpen, hold }: { base: string; day: string; zone: string; channel?: string; perms: readonly string[]; ideas: Ideas | null; drafts: readonly ContentItem[]; /** There may be more than these. */ draftsCut: boolean; copies: readonly ContentItem[]; tab: Tab; onTab: (t: Tab) => void; headRef: React.RefObject<HTMLHeadingElement | null>; onOpen: (id: string) => void; hold: (open: boolean) => void }) {
  const head = useId();
  const tabs = useId();
  const [shown, setShown] = useState(ROWS);
  const canCreate = perms.includes("content.create");
  const short = ideas?.short, review = ideas?.review;
  const hideIdea = (id: string) => {
    [short, review].forEach((l) => l?.hide([id]));
    setMarked((was) => new Map([...was].filter(([m]) => m !== id)));
  };
  const readIdeas = () => void [short, review].forEach((l) => void l?.refresh());
  // From the first Shortlist or Show more on, the rows on screen keep their places, whatever the next reads say, until the
  // list is opened afresh: another kind here, another day or filter (PlanList's key). `marked`: the ideas just shortlisted.
  const [marked, setMarked] = useState<ReadonlyMap<string, IdeaRow>>(new Map());
  const mark = (o: IdeaRow, on: boolean) => setMarked((was) => new Map(on ? [...was, [o.id, { ...o, status: "SHORTLISTED" }]] : [...was].filter(([id]) => id !== o.id)));
  const [stay, setStay] = useState<{ tab: Tab; ids: readonly string[] } | null>(null);
  const placed = stay?.tab === tab ? stay.ids : null;
  const { plan, dialog } = usePlanPost({ base, perms, onOpenPost: onOpen, onPlanned: (id) => { hideIdea(id); readIdeas(); }, onMoved: readIdeas, focusId: head, day, channel });
  // The post whose date window is open, or that is being copied: its row stays, whatever the next read says.
  const [dating, setDating] = useState<ContentItem | null>(null);
  const [copying, setCopying] = useState<ContentItem | null>(null);
  const busy = !!dialog || !!dating || !!copying;
  useEffect(() => {
    hold(busy);
    return () => hold(false);
  }, [hold, busy]);

  const read = useMemo<Entry[]>(() => {
    const idea = (o: IdeaRow): Entry => ({ id: `idea-${o.id}`, kind: "idea", idea: o });
    const post = (kind: "draft" | "copy") => (p: ContentItem): Entry => ({ id: `${kind}-${p.id}`, kind, post: p });
    // Pages after the first go to the end, so Show more never moves what is on screen.
    const chosen = byWindow(short?.items ?? [], day, zone).map(idea);
    // The two lists are read apart: one just shortlisted can be in both for a moment.
    const had = new Set(chosen.map((e) => e.id));
    const fresh = byWindow(review?.items ?? [], day, zone).map((o) => idea(marked.get(o.id) ?? o)).filter((e) => !had.has(e.id));
    const now = Date.now();
    const past = (p: ContentItem) => Date.parse(p.scheduledFor!) <= now;
    return [
      ...chosen.slice(0, IDEAS_PAGE_SIZE), ...drafts.map(post("draft")), ...copies.filter(past).map(post("copy")),
      ...fresh.slice(0, IDEAS_PAGE_SIZE), ...copies.filter((p) => !past(p)).map(post("copy")),
      ...chosen.slice(IDEAS_PAGE_SIZE), ...fresh.slice(IDEAS_PAGE_SIZE),
    ];
  }, [short?.items, review?.items, marked, drafts, copies, day, zone]);
  const entries = useMemo<Entry[]>(() => {
    if (!placed) return read;
    const byId = new Map(read.map((e) => [e.id, e]));
    // Shortlisted here, but on a page of the shortlisted ones not read yet.
    for (const o of marked.values()) if (!byId.has(`idea-${o.id}`)) byId.set(`idea-${o.id}`, { id: `idea-${o.id}`, kind: "idea", idea: o });
    return [...placed.flatMap((id) => byId.get(id) ?? []), ...read.filter((e) => !placed.includes(e.id))];
  }, [read, placed, marked]);
  // The totals follow a moment after a change here: never fewer than are listed.
  const ideaCount = ideas ? Math.max((left(ideas.short) ?? 0) + (left(ideas.review) ?? 0), entries.filter((e) => e.kind === "idea").length) : 0;
  const counts: Record<Entry["kind"], number> = { idea: ideaCount, draft: drafts.length, copy: copies.length };
  const kinds = (["idea", "draft", "copy"] as const).filter((k) => counts[k] > 0);
  // The kind chosen may have run out meanwhile.
  const at = tab && counts[tab] ? tab : "";
  const total = at ? counts[at] : counts.idea + counts.draft + counts.copy;
  const mine = at ? entries.filter((e) => e.kind === at) : entries;
  const top = mine.slice(0, shown);
  const open = copying ? { id: `copy-${copying.id}`, kind: "copy" as const, post: copying } : dating ? { id: `draft-${dating.id}`, kind: "draft" as const, post: dating } : null;
  const rows = open && !top.some((e) => e.id === open.id) ? [...top, open] : top;
  const onScreen = rows.map((e) => e.id);
  const keepPlaces = () => setStay({ tab, ids: onScreen });
  if (placed && placed.join() !== onScreen.join()) keepPlaces();
  const loading = !!ideas && at !== "draft" && at !== "copy" && ((!short!.items && !short!.failed) || (!review!.items && !review!.failed));
  const failed = [short, review].filter((l) => l && !l.items && l.failed);
  const page = [short, review].find((l) => l?.hasMore);
  const showMore = () => {
    keepPlaces();
    setShown((n) => n + ROWS);
    if (shown + ROWS >= mine.length && at !== "draft" && at !== "copy") void page?.loadMore();
  };

  // A row just dated (or whose copy was) leaves with the button focus went back to: focus then goes to the heading.
  const dated = useRef<string | null>(null);
  useEffect(() => {
    if (dated.current === null || busy || drafts.some((p) => p.id === dated.current)) return;
    dated.current = null;
    const timer = focusIfLost(() => headRef.current);
    return () => clearTimeout(timer);
  }, [drafts, busy, headRef]);

  const list = useRef<HTMLUListElement>(null);
  const shortlist = async (o: IdeaRow) => {
    // Focus goes on to the next idea to decide on: this row stays, but its Shortlist button goes.
    const marks = [...(list.current?.querySelectorAll<HTMLElement>("[data-shortlist]") ?? [])];
    const after = marks[marks.findIndex((b) => b.dataset.shortlist === o.id) + 1]?.dataset.shortlist;
    keepPlaces();
    mark(o, true);
    focusIfLost(() => [...(list.current?.querySelectorAll<HTMLElement>("[data-shortlist]") ?? [])].find((b) => b.dataset.shortlist === after) ?? headRef.current);
    try {
      await request(`${base}/opportunities/${encodeURIComponent(o.id)}`, { method: "PATCH", body: JSON.stringify({ action: "shortlist" }) });
      toast({ tone: "success", title: shortlistedText(1), detail: o.title });
    } catch (e) {
      mark(o, false);
      toast({ tone: "warning", title: "Couldn’t shortlist the idea", detail: errorMessage(e) });
    } finally {
      readIdeas();
    }
  };

  return (
    <section aria-labelledby={head} className="flex min-w-0 flex-col gap-1">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h4 id={head} ref={headRef} tabIndex={-1} className={HEAD}>Plan this day</h4>
        {kinds.length > 1 && (
          <SegmentedRadios<Tab>
            label="Show" name={tabs} size="sm" scrollable value={at}
            onChange={(t) => { onTab(t); setShown(ROWS); setCopying(null); }}
            options={[{ value: "", label: TAB_LABEL[""] }, ...kinds.map((k) => ({ value: k as Tab, label: TAB_LABEL[k], count: k === "draft" && draftsCut ? undefined : counts[k] }))]}
          />
        )}
      </div>
      {failed.length > 0 && at !== "draft" && at !== "copy" && <LoadFailed what="the ideas" className="py-2" onRetry={() => failed.forEach((l) => void l!.reload())} />}
      {loading && !rows.length ? (
        <div className="pt-2"><ListSkeleton label="Loading what can go on this day" rows={6} /></div>
      ) : !rows.length ? (
        !failed.length && <p className={cn(NOTE, "py-2")}>{channel ? `No ideas or drafts for ${channelName(channel)} yet.` : "No ideas or drafts yet."} {canCreate && "Create a post, or let Scout find ideas."}</p>
      ) : (
        <ul ref={list} aria-labelledby={head} className="divide-y divide-border border-b border-border">
          {rows.map((e) =>
            e.kind === "idea" ? (
              <Idea key={e.id} idea={e.idea} day={day} zone={zone} onPlan={plan} onShortlist={canCreate ? shortlist : undefined} />
            ) : e.kind === "draft" ? (
              <Row
                key={e.id} picture={postPicture(e.post)} icon={FileText} title={<OpenTitle item={e.post} onOpen={onOpen} />} why={e.post.latest?.body?.caption} meta={<PostMeta item={e.post} when="No date" />}
                action={!postDateRefusal(e.post.status, new Set(perms)) && (
                  <ChangeDateButton base={base} item={e.post} perms={perms} text="No date" day={day} onOpenChange={(o) => setDating(o ? e.post : null)} onSaved={() => (dated.current = e.post.id)} trigger={<Button size="sm" variant="outline" aria-label={`Set date: ${e.post.title}`}>Set date</Button>} />
                )}
              />
            ) : (
              <Row
                key={e.id} picture={postPicture(e.post)} icon={FileText} title={<OpenTitle item={e.post} onOpen={onOpen} />} why={e.post.latest?.body?.caption} meta={<PostMeta item={e.post} when={shortDay(e.post.scheduledFor!, zone)} />}
                action={<Button size="sm" variant="outline" aria-expanded={copying?.id === e.post.id} aria-label={`Copy to another channel: ${e.post.title}`} onClick={() => setCopying(copying?.id === e.post.id ? null : e.post)}>Copy<span className="@max-[1159px]/cal:hidden">to another channel</span></Button>}
              >
                {copying?.id === e.post.id && <CopyTo base={base} day={day} zone={zone} item={copying} channel={channel} perms={perms} onOpen={onOpen} onDated={() => { dated.current = e.id; setCopying(null); }} />}
              </Row>
            ),
          )}
        </ul>
      )}
      {(rows.length < total || mine.length > shown) && rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-muted-foreground tabular-nums">
          <Button size="sm" variant="outline" disabled={page?.more === "loading"} onClick={showMore}>{page?.more === "loading" ? "Loading…" : "Show more"}</Button>
          <span>{Math.min(rows.length, total)} of {total}{draftsCut && "+"}</span>
          {page?.more === "failed" && <span role="alert" className="text-destructive">Couldn&rsquo;t load more. Try again.</span>}
        </div>
      )}
      {(short?.failed || review?.failed) && !failed.length && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh the ideas. Showing the last update.</p>}
      {dialog}
    </section>
  );
}

function Idea({ idea: o, day, zone, onPlan, onShortlist }: { idea: IdeaRow; day: string; zone: string; onPlan?: (id: string) => void; onShortlist?: (o: IdeaRow) => void }) {
  const short = o.status === "SHORTLISTED";
  const product = o.products?.[0];
  return (
    <Row
      picture={productPicture(product?.imageUrl)}
      icon={Lightbulb}
      title={<p className="text-sm font-medium break-words">{o.title}</p>}
      why={o.summary || o.reason}
      meta={
        <>
          {short && <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-foreground"><Bookmark aria-hidden className="size-3.5 fill-wave text-wave" />Shortlisted</span>}
          {!short && <span className="whitespace-nowrap">{o.status === "NEEDS_REFRESH" ? "Needs a re-check" : "New idea"}</span>}
          {coversDay(o, day, zone) && <span title={o.timing ?? undefined} className="font-medium whitespace-nowrap text-foreground">Fits this day</span>}
          {o.channels.map((c) => <IdeaChannel key={c} channel={c} />)}
          {product && <span className="max-w-full truncate @max-[1159px]/cal:hidden">{productName(product.title)}</span>}
        </>
      }
      action={
        o.inWorkflow ? <span className="text-xs text-muted-foreground">Waiting in a workflow</span> : (
          <>
            {!short && onShortlist && <Button size="sm" variant="ghost" title="Shortlist" data-shortlist={o.id} aria-label={`Shortlist: ${o.title}`} className="w-8 px-0 pointer-coarse:w-11" onClick={() => onShortlist(o)}><Bookmark aria-hidden /></Button>}
            {onPlan && ideaPlannable({ status: o.status, validUntil: o.validUntil ?? null, inWorkflow: o.inWorkflow }, new Date()) && <Button size="sm" variant="outline" aria-label={`Plan post: ${o.title}`} onClick={() => onPlan(o.id)}>Plan post</Button>}
          </>
        )
      }
    />
  );
}

/** The editor's own Add channel under a post, then the copy's date: the day being planned. */
function CopyTo({ base, day, zone, item, channel, perms, onOpen, onDated }: { base: string; day: string; zone: string; item: ContentItem; channel?: string; perms: readonly string[]; onOpen: (id: string) => void; onDated: () => void }) {
  const later = Date.parse(item.scheduledFor!) > Date.now();
  const made = () => {
    void fetchShared(`${base}/content`, true).catch(() => undefined);
    refetchShared(`${base}/content?`);
  };
  const its = shortDay(item.scheduledFor!, zone);
  return (
    <>
    {later && <p className="text-xs text-muted-foreground">The copy starts on this post&rsquo;s date, {its}. Once it is made you can put it on this day. This post stays on {its}.</p>}
    <AlsoOnChannel
      url={`${base}/content/${encodeURIComponent(item.id)}`} item={item} waits={false} heading="h5" onMade={made} onOpen={onOpen} offer
      after={(copy) => (
        <>
          {!copy.differs && `${later ? `It is on ${its}, like the first post, which stays there` : "It is under Drafts"}${channel && !platformsOf(channel).includes(copy.tick) ? ` in the ${PLATFORM_LABEL[copy.tick]} calendar` : ""}. `}
          <span className="mt-2 flex flex-wrap gap-2">
            {!copy.differs && !postDateRefusal("AWAITING_APPROVAL", new Set(perms)) && (
              <ChangeDateButton
                base={base} item={{ id: copy.id, title: item.title, status: "AWAITING_APPROVAL", scheduledFor: null }} perms={perms} text="No date" day={day} onSaved={onDated}
                trigger={<Button size="sm" variant="outline">Put it on this day</Button>}
              />
            )}
            <Button id="ed-channels-made" size="sm" variant="ghost" onClick={() => onOpen(copy.id)}>Open it</Button>
          </span>
        </>
      )}
    />
    </>
  );
}

/** A day that is over: what went out and what didn't, the latest first. A missed post can be given a new date. */
function Gone({ posts, now, base, perms, zone, onOpen, hold }: { posts: readonly ContentItem[]; now: Date; base: string; perms: readonly string[]; zone: string; onOpen: (id: string) => void; hold: (open: boolean) => void }) {
  const id = useId();
  const [all, setAll] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  // A post given a new date leaves the list with the button focus went back to: focus then goes to the heading.
  const moved = useRef<string | null>(null);
  useEffect(() => {
    if (moved.current === null || posts.some((p) => p.id === moved.current)) return;
    moved.current = null;
    focusIfLost(() => head.current);
  }, [posts]);
  const shown = all ? posts : posts.slice(0, ROWS);
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1">
      <h4 id={id} ref={head} tabIndex={-1} className={cn(HEAD, "flex min-h-8 items-center")}>Published and missed up to this day</h4>
      {!posts.length ? (
        <p className={NOTE}>No published or missed posts in the weeks up to this day.</p>
      ) : (
        <ul aria-labelledby={id} className="divide-y divide-border border-b border-border">
          {shown.map((p) => {
            const missed = isMissed(p, now);
            return (
              <Row
                key={p.id} picture={postPicture(p)} icon={FileText} title={<OpenTitle item={p} onOpen={onOpen} />} why={p.publishError ?? p.latest?.body?.caption}
                meta={<>{missed && <span className="font-medium text-destructive">Missed</span>}<PostMeta item={p} when={`${shortDay(p.scheduledFor!, zone)}, ${shortTime(p.scheduledFor!, zone)}`} /></>}
                action={missed && !postDateRefusal(p.status, new Set(perms)) && <ChangeDateButton base={base} item={p} perms={perms} text="" askNext onOpenChange={hold} onSaved={() => (moved.current = p.id)} trigger={<Button size="sm" variant="outline" aria-label={`Move to a new date: ${p.title}`}>New date</Button>} />}
              />
            );
          })}
        </ul>
      )}
      {shown.length < posts.length && <div className="pt-2"><Button size="sm" variant="outline" onClick={() => setAll(true)}>Show all {posts.length}</Button></div>}
    </section>
  );
}

/** The next planned posts after the day, whatever their month: from the calendar's list. `wide`: the main column of a day that is over. */
function NextUp({ coming, cut, zone, today, wide, onOpen, onPickDay, more }: { coming: readonly ContentItem[]; cut: boolean; zone: string; today: string; wide: boolean; onOpen: (id: string) => void; onPickDay: (day: string) => void; more?: ReactNode }) {
  const id = useId();
  const first = coming[0] ? zoneDay(new Date(coming[0].scheduledFor!), zone) : null;
  const when = (p: ContentItem) => `${shortDay(p.scheduledFor!, zone)}, ${shortTime(p.scheduledFor!, zone)}`;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h4 id={id} className={HEAD}>Next up</h4>
        {coming.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{coming.length}{cut && "+"} planned</span>}
      </div>
      {!coming.length ? (
        <p className={NOTE}>{cut ? "Later posts aren’t loaded here." : "Nothing planned after this."}</p>
      ) : wide ? (
        <ul aria-labelledby={id} className="divide-y divide-border border-b border-border">
          {coming.slice(0, ROWS).map((p) => <Row key={p.id} picture={postPicture(p)} icon={FileText} title={<OpenTitle item={p} onOpen={onOpen} />} why={p.latest?.body?.caption} meta={<PostMeta item={p} when={when(p)} />} />)}
        </ul>
      ) : (
        <ul aria-labelledby={id} className="flex flex-col gap-3">
          {coming.slice(0, 3).map((p) => {
            const Mark = channelIcon(p.channel);
            return (
              <li key={p.id} className="flex gap-2">
                <Mark aria-hidden className="mt-0.5 size-4 shrink-0" />
                <div className="flex min-w-0 flex-col">
                  <OpenTitle item={p} onOpen={onOpen} className="line-clamp-2" />
                  <span className="text-xs text-muted-foreground tabular-nums">{when(p)} &middot; {statusText(p)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-2 empty:hidden">
        {first && first !== NO_DATE && first !== today && <Button size="sm" variant={wide ? "outline" : "ghost"} className={wide ? undefined : "-ml-3"} onClick={() => onPickDay(first)}>Go to {inWords(first, { weekday: "short", day: "numeric", month: "short" })}</Button>}
        {more}
      </div>
    </section>
  );
}

/** Each channel of the pills: its account as it stands, what is planned on it, and planning it alone. What needs someone first. */
function Channels({ base, day, today, zone, channel, whole, channels, conns, coming, cut, canManage, onNewPost, onAgents, onRetryConns }: { base: string; day: string; today: string; zone: string; channel?: string; /** No product filter: the server's own count of posts without an account holds. */ whole: boolean; channels: readonly ChannelState[] | null; conns: Conns; coming: readonly ContentItem[]; cut: boolean; canManage: boolean; onNewPost?: PlannerActions["onNewPost"]; onAgents?: PlannerActions["onAgents"]; onRetryConns?: () => void }) {
  const id = useId();
  const head = useRef<HTMLHeadingElement>(null);
  const summary = useJob(summaryUrl(base), { pick: pickSummary as (d: never) => ChannelSummary[], intervals: JOB_INTERVALS.socialLanding }).data;
  const plans = useMemo(() => channelPlans(channels ?? [], coming, channel), [channels, coming, channel]);
  // Every future post the server says can't go out for want of an account, however far ahead.
  const stuck = whole && summary ? (channel ? rowDisconnected(summary, channel) : summary.reduce((n, s) => n + (s.disconnected ?? 0), 0)) : 0;
  const shut = plans.some((p) => p.kind !== "connected" && !(p.kind === "manual" && p.closed));
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h4 id={id} ref={head} tabIndex={-1} className={cn(HEAD, "flex min-h-8 items-center")}>Channels</h4>
      {stuck > 0 && (
        <div className="flex flex-col items-start gap-2 rounded-inset bg-warning/10 p-3 text-sm">
          <p><span className="font-semibold text-warning-ink">{itemCount(stuck, ["planned post has", "planned posts have"])} no connected account.</span> {stuck === 1 ? "It" : "They"} can&rsquo;t go out until {canManage ? "you connect one" : "someone connects one"}.</p>
          {canManage && <Button asChild size="sm" variant="outline"><Link href={CONNECTIONS_PAGE}>Connect channels</Link></Button>}
        </div>
      )}
      {conns === null ? (
        <ListSkeleton label="Checking the channels" rows={5} rowClass="h-10" />
      ) : conns === "failed" ? (
        onRetryConns ? (
          // The button goes while they are read: focus waits on the heading.
          <LoadFailed what="the channels" onRetry={() => { head.current?.focus(); onRetryConns(); }} />
        ) : (
          <p className={NOTE}>Couldn&rsquo;t load the channels.</p>
        )
      ) : conns === "hidden" ? (
        <p className={NOTE}>Your role doesn&rsquo;t show which accounts are connected.</p>
      ) : (
        <ul aria-labelledby={id} className="divide-y divide-border @max-[799px]/cal:pr-[max(0px,calc(var(--assistant-fab-w,0px)-2.5rem))]">
          {plans.map((c) => {
            const Mark = channelIcon(c.filter);
            const next = c.next && zoneDay(new Date(c.next.scheduledFor!), zone);
            const agents = onAgents && agentsPlan(c.filter) ? onAgents : undefined;
            return (
              <li key={c.filter} className="flex items-center gap-2.5 py-2.5">
                <Mark aria-hidden className="size-5 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">{c.name}</span>
                  <span className={cn("text-xs", c.kind === "reconnect" ? "font-medium text-destructive" : "text-muted-foreground")}>{c.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{next ? `${c.planned}${cut ? "+" : ""} planned, next ${next === today ? "today" : inWords(next, { day: "numeric", month: "short" })}` : "Nothing planned"}</span>
                </div>
                {onNewPost && (
                  agents ? (
                    <PlanMenu name={c.name} onNewPost={() => onNewPost(day, c.filter)} onAgents={() => agents(day, c.filter)} />
                  ) : (
                    <Button size="sm" variant="outline" aria-label={`Plan ${c.name}`} onClick={() => onNewPost(day, c.filter)}>Plan</Button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!stuck && shut && canManage && conns !== "hidden" && conns !== "failed" && conns !== null && <Button asChild size="sm" variant="ghost" className="-ml-3 self-start"><Link href={CONNECTIONS_PAGE}>Manage connections</Link></Button>}
    </section>
  );
}

/** A channel's Plan, with a choice. What it picks opens once the menu is gone and its button has focus, which the window then gives back there. */
function PlanMenu({ name, onNewPost, onAgents }: { name: string; onNewPost: () => void; onAgents: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const picked = useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button ref={button} size="sm" variant="outline" aria-label={`Plan ${name}`} className="gap-1">Plan<ChevronDown aria-hidden className="@min-[800px]/cal:@max-[1159px]/cal:hidden" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(e) => {
          const open = picked.current;
          if (!open) return;
          picked.current = null;
          e.preventDefault();
          button.current?.focus();
          open();
        }}
      >
        <DropdownMenuItem onSelect={() => (picked.current = onNewPost)}><CalendarPlus aria-hidden />Create a post</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => (picked.current = onAgents)}><Sparkles aria-hidden />Generate with agents</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Route } from "lucide-react";
import { ideaView, type IdeaView } from "@/components/agents/drawer/idea-actions";
import { usePlanPost } from "@/components/agents/drawer/plan-post-dialog";
import { ListSkeleton } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect } from "@/components/ui/filter-select";
import { Input } from "@/components/ui/input";
import { LoadFailed } from "@/components/ui/load-failed";
import { Pagination } from "@/components/ui/pagination";
import { SearchField } from "@/components/ui/search-field";
import { PUBLISH_ISSUE } from "@/components/workspace/content-panels";
import { dateText } from "@/components/workspace/post-date-field";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { POST_STEP_LABEL, stageHint } from "@/lib/agent-workflow";
import { stepsText, trackFromSearch, trackNarrowed, trackUrl, withDay, withTrack, type TrackFilter } from "@/lib/idea-track";
import { postedByHand } from "@/lib/new-post";
import { CHANNEL_LABEL, channelIcon } from "@/lib/post-labels";
import { TONE_DOT, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import { navigate } from "@/lib/workspace-view";
import type { Zones } from "@/lib/zoned-time";
import { isOverdue, POST_PATH, POST_STEPS, postPlace, TRACK_PAGE_SIZE, TRACK_REST, TRACK_REST_MAX, type PostStep, type TrackGroup, type TrackIdea, type TrackPage, type TrackPost } from "@/shared";

const pickPage = (d: TrackPage) => d;
const HEADING = "track-h";
/** An idea's own state in words (the card's reading of it, ideaView). */
const IDEA_STATE: Record<IdeaView["kind"], string> = {
  review: "To decide", refresh: "To decide", shortlisted: "Shortlisted", held: "Waiting in a workflow", planned: "Planned", snoozed: "Snoozed", dismissed: "Dismissed", archived: "Archived", expired: "Window passed",
};
const STEP_TONE: Record<PostStep, Tone> = { planned: "muted", brief: "muted", writing: "info", check: "info", awaiting: "info", approved: "good", scheduled: "info", published: "good", attention: "bad", rejected: "bad" };
const postsText = (n: number) => `${n} ${n === 1 ? "post" : "posts"}`;
const ideasText = (n: number) => `${n} ${n === 1 ? "idea" : "ideas"}`;
/** One set of columns for the ideas and their posts, so dates and steps line up; a post's title takes the State and Posts columns. */
const COLS = "@min-[900px]/cal:grid-cols-[minmax(0,5fr)_9rem_4rem_minmax(0,4fr)_minmax(0,4fr)]";
/** The address now, not this render's: a search typed just before another filter is picked stays. */
const current = () => trackFromSearch(new URLSearchParams(window.location.search));

/**
 * The calendar's Track view: each idea with its posts, the day each goes out and the step it is at; the posts not from an
 * idea in one group at the end. Read-only but for Plan post; a post opens in the calendar's own panel (`onOpen`).
 *
 * Failure modes: a read that fails keeps the last answer and says so, and the next poll tries again; a post that moved
 * or an idea that went while this is open is put right by the next poll (20 s) or on opening or closing a post, since
 * every answer is the whole page; an idea a link names that is gone, or not for this person to see, says only that it
 * isn't on the list.
 */
export function TrackView({ base, perms, zones, selectedId, onOpen, onOpenIdeas, viewSwitch, actions, notice, strip }: {
  base: string;
  perms: readonly string[];
  zones: Zones;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onOpenIdeas?: () => void;
  viewSwitch: ReactNode;
  actions: ReactNode;
  notice: ReactNode;
  strip: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const filter = trackFromSearch(new URLSearchParams(useSearchParams().toString()));
  const narrowed = trackNarrowed(filter);
  const go = useCallback((f: TrackFilter) => navigate(router, `${pathname}?${withTrack(window.location.search, f)}`, pathname, "replace"), [router, pathname]);
  // Clear filters starts a new search box, so a search still waiting in the old one (SearchField's delay) doesn't come back.
  const [cleared, setCleared] = useState(0);
  const search = useCallback((q: string) => go({ ...current(), page: undefined, q: q || undefined }), [go]);

  const filterKey = trackUrl(base, { ...filter, page: undefined }, TRACK_REST);
  // How many of the posts not from an idea to read: back to the first ones for another filter.
  const [restFor, setRestFor] = useState({ key: filterKey, n: TRACK_REST });
  const rest = restFor.key === filterKey ? restFor.n : TRACK_REST;
  const { data, failed, reload } = useJob(trackUrl(base, filter, rest), { pick: pickPage as (d: never) => TrackPage, intervals: JOB_INTERVALS.agentWatch });
  // A new filter keeps the last answer on screen until its own comes, its rows open or closed as they were. Rows are open
  // while a filter picks out posts, since those are what was asked for.
  const asked = { key: filterKey, open: !!(filter.step || filter.from || filter.to || filter.idea) };
  const [last, setLast] = useState<(typeof asked & { page: TrackPage }) | null>(null);
  // Only a new answer: on the render that changes the filter, useJob still holds the old one.
  if (data && last?.page !== data) setLast({ ...asked, page: data });
  const page = data ?? last?.page ?? null;
  const shown = data || !last ? asked : last;

  // What was done in the post's panel shows as it closes or moves to another post, not a poll later.
  const [seenId, setSeenId] = useState(selectedId);
  useEffect(() => {
    if (seenId === selectedId) return;
    setSeenId(selectedId);
    void reload();
  }, [seenId, selectedId, reload]);

  // Rows opened or closed by hand, until another filter's answer shows.
  const [byHand, setByHand] = useState<{ key: string; rows: ReadonlyMap<string, boolean> }>({ key: filterKey, rows: new Map() });
  const rowsNow = byHand.key === shown.key ? byHand.rows : new Map<string, boolean>();
  const isOpen = (id: string) => rowsNow.get(id) ?? shown.open;
  const toggle = (id: string, open: boolean) => setByHand({ key: shown.key, rows: new Map(rowsNow).set(id, open) });

  const onPlanned = (id: string) => {
    toggle(id, true);
    void reload();
  };
  const { plan, dialog } = usePlanPost({ base, perms, onOpenPost: onOpen, onPlanned, onMoved: reload, focusId: HEADING });

  const ideasButton = onOpenIdeas && <Button size="sm" onClick={onOpenIdeas}>Open Scout&rsquo;s ideas</Button>;
  const nothing = !!page && page.total === 0 && !page.rest;
  const noPosts = !!page && !narrowed && !page.rest && page.page === 1 && page.ideas.every((o) => !o.postCount);
  return (
    <div className="flex flex-1 flex-col @container/cal">
      <div className="flex flex-col gap-2 border-b border-border px-4 py-2 @max-[640px]/cal:px-2">
        <div className="flex flex-wrap items-center gap-2">
          {viewSwitch}
          <span className="ml-auto flex items-center gap-2">{actions}</span>
        </div>
        <div role="group" aria-label="Filter ideas" className="flex flex-wrap items-center gap-2">
          <SearchField key={cleared} label="Search by idea name" placeholder="Search by idea name" value={filter.q ?? ""} onChange={search} className="min-w-48 flex-1 basis-56" />
          <FilterSelect label="Step" value={filter.step ?? ""} onChange={(v) => go({ ...current(), page: undefined, step: (v || undefined) as PostStep | undefined })} options={[{ value: "", label: "Any step" }, ...POST_STEPS.map((s) => ({ value: s, label: POST_STEP_LABEL[s] }))]} />
          <DayField label="From" value={filter.from ?? ""} max={filter.to} onChange={(d) => go(withDay(current(), "from", d))} />
          <DayField label="To" value={filter.to ?? ""} min={filter.from} onChange={(d) => go(withDay(current(), "to", d))} />
          {narrowed && (
            <Button size="sm" variant="ghost" onClick={() => { setCleared((n) => n + 1); go({}); }}>
              {filter.idea ? "Show all ideas" : "Clear filters"}
            </Button>
          )}
        </div>
      </div>
      {notice}
      {dialog}
      <h2 id={HEADING} tabIndex={-1} className="px-4 pt-3 text-sm font-semibold outline-none @max-[640px]/cal:px-2">
        Ideas and their posts
        {page && !nothing && <span className="font-normal text-muted-foreground tabular-nums"> &middot; {ideasText(page.total)}</span>}
      </h2>
      <p role="status" className="sr-only">{data ? `${ideasText(data.total)}${data.rest ? `, and ${postsText(data.rest.matched)} not from an idea` : ""}` : ""}</p>
      {failed && data && <p className="px-4 pt-2 text-xs text-muted-foreground @max-[640px]/cal:px-2">Couldn&rsquo;t refresh. Showing the last update.</p>}
      {failed && !data ? (
        <LoadFailed what="the ideas and their posts" onRetry={() => void reload()} className="p-4" />
      ) : !page ? (
        <div className="min-h-48 p-4"><ListSkeleton label="Loading the ideas and their posts" rows={4} /></div>
      ) : nothing ? (
        <div aria-busy={!data} className={cn("p-4 @max-[640px]/cal:px-2", !data && "opacity-60")}>
          {!narrowed ? (
            <EmptyState variant="bare" headingLevel="h3" icon={Route} title="Nothing to follow yet" description="Each idea shows here with its posts, the day each one goes out and the step it is at. Start with an idea from Scout." action={ideasButton} />
          ) : (
            <p className="text-sm text-muted-foreground">{trackNarrowed({ ...filter, idea: undefined }) ? "No ideas or posts match these filters." : "This idea isn’t on the list any more."}</p>
          )}
        </div>
      ) : (
        <div aria-busy={!data} className={cn("flex flex-col gap-3 p-4 transition-opacity motion-reduce:transition-none @max-[640px]/cal:px-2", !data && "opacity-60")}>
          {noPosts && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-card-line bg-muted/50 px-4 py-3">
              <p className="text-sm">{perms.includes("content.create") ? "No posts yet. Shortlist an idea you like, then plan its post: it shows here with its day and its step." : "No posts yet. A post planned from an idea shows here with its day and its step."}</p>
              {ideasButton}
            </div>
          )}
          {page.ideas.length > 0 && (
            <div>
              <div aria-hidden className={cn("hidden gap-4 pb-1.5 pl-11 pr-4 text-xs text-muted-foreground @min-[900px]/cal:grid", COLS)}>
                <span>Idea</span><span>State</span><span>Posts</span><span>Next date</span><span>Where the posts are</span>
              </div>
              <ul aria-labelledby={HEADING} className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
                {page.ideas.map((o) => (
                  <IdeaRow key={o.id} o={o} zones={zones} open={isOpen(o.id)} onToggle={toggle} onPlan={plan}>
                    <PostRows posts={o.posts} label={`Posts from ${o.title}`} zones={zones} selectedId={selectedId} onOpen={onOpen} />
                  </IdeaRow>
                ))}
              </ul>
              {page.total > TRACK_PAGE_SIZE && (
                <Pagination label="Idea pages" page={page.page} loading={data ? null : (filter.page ?? 1)} totalPages={Math.ceil(page.total / TRACK_PAGE_SIZE)} total={page.total} pageSize={TRACK_PAGE_SIZE} shown={page.ideas.length} onPage={(n) => go({ ...current(), page: n })} />
              )}
            </div>
          )}
          {page.rest && (
            <section aria-label="Posts not from an idea" className="overflow-hidden rounded-card border border-border bg-card">
              <GroupLine id="rest" open={isOpen("rest")} onToggle={toggle} title="Not from an idea" state={null} g={page.rest} zones={zones} />
              {isOpen("rest") && (
                <div id="track-rest" className="border-t border-border bg-muted/30">
                  <Matching shown={page.rest.matched} all={page.rest.postCount} />
                  <PostRows posts={page.rest.posts} label="Posts not from an idea" zones={zones} selectedId={selectedId} onOpen={onOpen} />
                  {page.rest.matched > page.rest.posts.length && (
                    <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                      <span className="tabular-nums">Showing {page.rest.posts.length} of {page.rest.matched}.</span>
                      {page.rest.posts.length < TRACK_REST_MAX ? (
                        <Button size="sm" variant="secondary" disabled={!data} onClick={() => setRestFor({ key: filterKey, n: Math.min(TRACK_REST_MAX, rest * 2) })}>Show more posts</Button>
                      ) : (
                        <span>Pick a step or days to see the others.</span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
      <div className="mt-auto">{strip}</div>
    </div>
  );
}

const wholeDay = (v: string) => /^20\d{2}-/.test(v);
/**
 * A day of the range. A native date field reports each key as a date: a half-typed year ("0002-12-10") waits for the
 * rest, and so does a typed day past the range's other end (`min`, `max`: "2" of "25"), until the field is left. Applied
 * at once, it would pull the other end along. A day picked with the mouse is whole.
 */
function DayField({ label, value, min, max, onChange }: { label: string; value: string; min?: string; max?: string; onChange: (day: string) => void }) {
  const typing = useRef(false);
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {label}
      <Input
        type="date"
        min="2000-01-01"
        max="2099-12-31"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const day = e.target.value;
          if (wholeDay(day) && !(typing.current && ((min && day < min) || (max && day > max)))) onChange(day);
        }}
        onKeyDown={() => { typing.current = true; }}
        onPointerDown={() => { typing.current = false; }}
        onBlur={(e) => {
          if (wholeDay(e.target.value)) {
            if (e.target.value !== value) onChange(e.target.value);
            return;
          }
          // Emptied, or left half typed: no day.
          setText("");
          if (value) onChange("");
        }}
        className="h-8 w-auto px-2 text-xs md:text-xs pointer-coarse:h-11"
      />
    </label>
  );
}

function IdeaRow({ o, zones, open, onToggle, onPlan, children }: { o: TrackIdea; zones: Zones; open: boolean; onToggle: (id: string, open: boolean) => void; onPlan?: (id: string) => void; children: ReactNode }) {
  const kind = ideaView(o, Date.now()).kind;
  // As on the idea card: also a planned idea whose posts were all cancelled.
  const plannable = !o.postCount && (kind === "shortlisted" || kind === "planned");
  return (
    <li>
      <GroupLine
        id={o.id}
        open={open}
        onToggle={onToggle}
        title={o.title}
        state={IDEA_STATE[kind]}
        g={o}
        zones={zones}
        action={plannable && onPlan && <Button size="sm" aria-label={`Plan post: ${o.title}`} className="pointer-coarse:min-h-11" onClick={() => onPlan(o.id)}>Plan post</Button>}
      />
      {open && o.postCount > 0 && (
        <div id={`track-${o.id}`} className="border-t border-border bg-muted/30">
          <Matching shown={o.posts.length} all={o.postCount} />
          {children}
        </div>
      )}
    </li>
  );
}

/** Said when a filter leaves some of the group's posts out, since its line counts them all. */
function Matching({ shown, all }: { shown: number; all: number }) {
  if (shown >= all) return null;
  return <p className="pl-11 pr-4 pt-2 text-xs text-muted-foreground">{shown ? `${shown} of ${postsText(all)} match the filters.` : `None of its ${postsText(all)} match the filters.`}</p>;
}

/** An idea's line (or the last group's): a button that opens its posts, or plain text for an idea that has none. */
function GroupLine({ id, open, onToggle, title, state, g, zones, action }: { id: string; open: boolean; onToggle: (id: string, open: boolean) => void; title: string; state: string | null; g: TrackGroup; zones: Zones; action?: ReactNode }) {
  const row = "flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-2.5 text-left";
  const body = (
    <span className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5 text-xs @min-[900px]/cal:grid", COLS)}>
      <span className="min-w-0 basis-full break-words text-sm font-medium">{title}</span>
      <span className="text-muted-foreground empty:hidden @min-[900px]/cal:empty:inline">{state}</span>
      {g.postCount > 0 ? (
        <>
          <span className="text-muted-foreground tabular-nums">{postsText(g.postCount)}</span>
          <span className="tabular-nums">
            {g.nextAt ? <><span className="text-muted-foreground @min-[900px]/cal:sr-only">Next: </span>{dateText(g.nextAt, zones.brand, zones.viewer)}</> : <span className="text-muted-foreground">No date coming up</span>}
          </span>
          <span className="basis-full">{stepsText(g.steps)}</span>
        </>
      ) : (
        <span className="text-muted-foreground @min-[900px]/cal:col-span-3">No posts yet</span>
      )}
    </span>
  );
  if (!g.postCount) {
    return (
      <div className={row}>
        <span aria-hidden className="w-4 shrink-0" />
        {body}
        {action}
      </div>
    );
  }
  return (
    <button type="button" aria-expanded={open} aria-controls={open ? `track-${id}` : undefined} onClick={() => onToggle(id, !open)} className={cn(row, "hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}>
      <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} />
      {body}
    </button>
  );
}

function PostRows({ posts, label, zones, selectedId, onOpen }: { posts: readonly TrackPost[]; label: string; zones: Zones; selectedId: string | null; onOpen: (id: string) => void }) {
  const now = new Date();
  return (
    <ul aria-label={label} className="divide-y divide-border">
      {posts.map((p) => {
        const Mark = channelIcon(p.channel);
        // LinkedIn and X have no account to publish with, and a story planned by hand needs none.
        const account = p.byHand || postedByHand(p.channel) ? "Posted by hand" : (p.account ?? (p.account === null && p.step !== "published" ? "No account yet" : null));
        const note = p.publishIssue ? PUBLISH_ISSUE[p.publishIssue] : p.step === "writing" ? null : stageHint(p);
        const selected = selectedId === p.id;
        return (
          <li key={p.id}>
            <button type="button" aria-current={selected ? "true" : undefined} onClick={() => onOpen(p.id)} className={cn("grid min-h-11 w-full grid-cols-1 items-center gap-x-4 gap-y-1 py-2 pl-11 pr-4 text-left text-xs @min-[560px]/cal:grid-cols-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", COLS, selected && "bg-accent hover:bg-accent")}>
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden className="shrink-0"><Mark className="size-4" /></span>
                <span className="min-w-0 break-words">
                  <span className="font-medium">{CHANNEL_LABEL[p.channel] ?? p.channel}</span>
                  {account && <span className="text-muted-foreground"> &middot; {account}</span>}
                </span>
              </span>
              <span className="min-w-0 break-words text-sm @min-[900px]/cal:col-span-2">{p.title}</span>
              <span className={cn("tabular-nums", !p.scheduledFor && "text-muted-foreground")}>
                {dateText(p.scheduledFor, zones.brand, zones.viewer)}
                {isOverdue(p, now) && <span className="font-medium text-warning-ink"> &middot; Date passed</span>}
              </span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                <StageTrack p={p} />
                <span className="font-medium">{POST_STEP_LABEL[p.step]}</span>
                {note && <span className="text-muted-foreground">{note}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** How far along its way a post is, as a bar of its stages; the words beside it say the step. */
function StageTrack({ p }: { p: TrackPost }) {
  const place = postPlace(p.status);
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      {POST_PATH.map((s, i) => (
        <span key={s} aria-hidden className={cn("h-1.5 w-3 rounded-full", i < place ? "bg-muted-foreground/50" : i === place ? TONE_DOT[STEP_TONE[p.step]] : "bg-border")} />
      ))}
      <span className="sr-only">Stage {place + 1} of {POST_PATH.length}:</span>
    </span>
  );
}

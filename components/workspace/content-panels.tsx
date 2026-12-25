"use client";

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import dynamic from "next/dynamic";
import Link from "next/link";
import { postPreviewHref } from "@/components/workspace/post-editor/editor-access";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Compass, ExternalLink, Eye, LayoutList, LoaderCircle, Package, Pencil, SlidersHorizontal, Sparkles, TriangleAlert, Upload, X } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { getUnsaved } from "@/components/context/unsaved";
import { ApiError, errorMessage, request, type Connection } from "@/components/settings/api";
import { rememberFocus } from "@/components/settings/return-focus";
import { ListSkeleton } from "@/components/settings/shared";
import { LoadFailed } from "@/components/ui/load-failed";
import { useReveal } from "@/components/ui/skeleton";
import { useRunPrice } from "@/components/shell/use-plan-credits";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { useIndicator } from "@/components/ui/use-indicator";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { FilterSelect } from "@/components/ui/filter-select";
import { reelHref } from "@/components/reels/href";
import { AlsoOn } from "@/components/workspace/also-on";
import { NewPostDialog } from "@/components/workspace/new-post-dialog";
import { MakeFacebookReel, MakeFacebookStory } from "@/components/workspace/post-editor/also-on-channel";
import { useFacebookReels } from "@/components/workspace/use-facebook-reels";
import { ChannelCalendarHeader } from "@/components/social/channel-calendar-header";
import type { Conns } from "@/components/social/channel-connection";
import { CHANNEL_PROVIDER, PROVIDER_NAME, channelCounts, channelStates } from "@/lib/social-channels";
import { asRelease, ReleasePanel } from "@/components/workspace/release-panel";
import { AddDateButton, ChangeDateButton, deletable, DeletePostButton, PostDateRow } from "@/components/workspace/post-date-field";
import { FromIdea } from "@/components/workspace/from-idea";
import { PostStepLine } from "@/components/workspace/post-step-line";
import { StoryFrameStrip, type StoryFrameView } from "@/components/workspace/story-frame-strip";
import { TrackIdeaLink } from "@/components/calendar/track-idea-link";
import { withTrack } from "@/lib/idea-track";
import { alsoOnPosts, monthOfDay, parseDay, parseShow, PREVIEW_DAY, withPreviewLink, type PreviewLink } from "@/lib/calendar-preview";
import { navigate, postHref } from "@/lib/workspace-view";
import { PeekSlot, usePeekTitle } from "@/components/workspace/peek";
import { PostMessages, TellTeam, usePostMessages } from "@/components/workspace/post-messages";
import { AgentHeader } from "@/components/agents/agent-header";
import { DraftCard } from "@/components/workspace/draft-card";
import { ReviewHeader } from "@/components/workspace/post-review/review-header";
import { EDITABLE } from "@/components/workspace/release";
import { ChecksSection, goToSection } from "@/components/workspace/post-review/checks-section";
import { BriefSection, type Brief } from "@/components/workspace/post-review/brief-section";
import { DraftSection } from "@/components/workspace/post-review/draft-section";
import type { ReviewSection } from "@/components/workspace/post-review/section-strip";
import { decisionWaits, pictureState, readinessPill } from "@/components/workspace/post-review/review-state";
import { PreviewSection, previewKind } from "@/components/workspace/post-review/preview-section";
import { blockingFindings, decideText, GoToApproval, NeedsAttention, personOnly } from "@/components/workspace/needs-attention";
import { IdeasLoading } from "@/components/workspace/overview-skeletons";
import { useInstant } from "@/components/workspace/use-instant";
import { useLoadOnScroll } from "@/components/workspace/use-load-on-scroll";
import { useReadAhead } from "@/components/workspace/use-read-ahead";
import { fetchShared, JOB_INTERVALS, sharedResponse, useBrandData, useJob } from "@/components/workspace/use-job";
import { useMonthPosts, type FilterProduct } from "@/components/workspace/use-month-posts";
import { loadPlanCredits, withPrice, workspaceIdOf } from "@/lib/plan-credits";
import { agentDoing, agentsAtWork, isHandReel, POST_STAGE_LABEL, POST_STAGE_SHORT, POST_STAGE_TINY, POST_STAGES, postStage, stageHint, stageQueue } from "@/lib/agent-workflow";
import { AgentWorkflowStrip } from "@/components/agents/agent-workflow-strip";
import { PlanWithAgents } from "@/components/agents/plan-with-agents";
import { IdeaCard } from "@/components/agents/drawer/idea-card";
import { useFeatureOn } from "@/components/shell/features";
import { agentsOfferedOn } from "@/lib/workflow";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";
import { TONE_CLASS, toneOf } from "@/lib/status";
import { channelSlug, IDEA_ACTION_TARGET, MAX_FILTER_PRODUCTS, MAX_WORKFLOW_IDEAS, productName, publicRefusal, safeHttpUrl, STATUS_GROUPS, type CheckResult, type IdeaActionKey, type IdeaProduct, type IdeaSignal, type IdeaStatus, type YouTubeSettings } from "@/shared";
import { activeFilterCount, filterItems, filterToSearch, localFilter, ownerLabel, type CalendarFilter } from "@/lib/calendar-filter";
import { ProductPicker, type PickedProduct } from "@/components/workflow/product-picker";
import type { CalendarProduct } from "@/components/calendar/day-planner";
import { PostTimeline } from "@/components/workflow/post-timeline";
import { preloadCurrentWorkflow } from "@/components/workflow/api";
import { type CardForm, newPostTime, gridRange, groupByDay, monthGrid, POST_NOUN, shortTime, zoneMonth } from "@/lib/calendar-month";
import { shortDay, yourTime, zoneDay, type Zones } from "@/lib/zoned-time";
import { useBrandTimes, useBrandZone } from "@/components/shell/brand-zone";
import { BrandZoneNotice, canSetZone } from "@/components/shell/brand-zone-notice";
import { CalendarCard, DayRow, MonthGrid } from "@/components/calendar/month-grid";
import { CalendarSkeleton, FramesLoading, ListFilterBars, MonthLegend, MonthLoading, offeredView, parseCalendarView, PostDrawerSkeleton, PreviewLoading, stripClass, ToolbarRowBars, TrackViewLoading, ViewLoading, VIEW_KEY, VIEW_LABEL, VIEW_SWITCH, viewsOffered, viewTab, type CalendarView } from "@/components/calendar/calendar-skeletons";
import { ensureWorkLanguage, isRunCancelled, translateIdeas, TranslateToggle, type TranslatedIdea } from "@/components/languages/languages";
import { badgeStatus, CHANNEL_LABEL, channelIcon, channelLabel, channelText, forFacebookToo, STATUS_LABEL, WONT_GO_OUT } from "@/lib/post-labels";
import { PUBLISH_ISSUE, statusText } from "@/lib/post-status";
import { isStoryChannel, postCardDetails, postCardLine, productLabel, storyEditText } from "@/lib/post-card";
import { PostThumb, useStableSignedUrl } from "@/components/workspace/post-thumb";
import { PlatformChips, PlatformFilter } from "@/components/filters/platform-filter";
import { useIdeasFilter, useIdeasPages } from "@/components/workspace/use-ideas-pages";
import { platformOptions } from "@/lib/platform-filter";
import { useMenuState } from "@/lib/menu-motion";
import { autoLoadOn, ideasAnnouncement, ideasFacetsUrl, type IdeasFilter, type IdeasVisit } from "@/lib/ideas-filter";
import { leavesList, shortlistedText, type IdeaActionBody } from "@/components/agents/drawer/idea-actions";
import { usePlanPost } from "@/components/agents/drawer/plan-post-dialog";
import { toast } from "@/components/ui/toast";
import { useOpenAgent } from "@/components/workspace/use-open-agent";

/* ───────────── shared types + data ───────────── */

export type Opportunity = {
  id: string;
  title: string;
  summary: string;
  angle: string;
  channels: string[];
  decision: "RECOMMEND" | "HOLD" | "REJECT";
  reason: string;
  score: number;
  timing: string | null;
  sources: { url: string; title: string }[];
  /** The legacy list (no paging parameters) returns only NEW, SHORTLISTED, DISMISSED and PLANNED; the lifecycle tabs every status. */
  status: IdeaStatus;
  /** Waiting in a content workflow (the server works it out): another workflow can't choose it. */
  inWorkflow?: boolean;
  createdAt?: string;
  updatedAt?: string;
  /** The idea lifecycle's dates (server/content/idea-lifecycle.ts): when a snooze ends, the last day it is good for (null: evergreen), its evidence. */
  snoozedUntil?: string | null;
  validUntil?: string | null;
  evidenceAt?: string;
  /** Why it was dismissed: only for people with content.create. */
  dismissReason?: string | null;
  /** A planned idea's posts. */
  postIds?: string[];
  /** The catalogue products it features and its signals (server/content/opportunity-list.ts decorate). */
  products?: IdeaProduct[];
  signals?: IdeaSignal[];
};
export type ContentItem = {
  id: string;
  title: string;
  channel: string;
  status: string;
  scheduledFor: string | null;
  pillar: string | null;
  brief: Record<string, unknown> | null;
  opportunity: { title: string } | null;
  /** The idea this post was planned from, if any. */
  opportunityId?: string | null;
  /** The last publish went wrong: FAILED = not posted (reason in publishError), CHECK = may have posted. */
  publishIssue: "FAILED" | "CHECK" | null;
  publishError: string | null;
  /** Booked, and its channel was switched off since: why it won't go out at its time. Its status stays SCHEDULED; older servers omit it. */
  wontGoOut?: string | null;
  /** A Creator run is writing it now (told to people who read the agents); older servers omit it. */
  writing?: boolean;
  /** Stories: planned to be posted by hand at `scheduledFor`, and the first rendered frame (signed link). */
  byHand?: boolean;
  firstFrameUrl?: string | null;
  /** Made in the reels studio: its plan, video and caption are changed in Reels. */
  studio?: boolean;
  /** The types a person can change this post to (an Instagram post: carousel, reel); empty, or missing from an older server: none offered. */
  changeTypes?: string[];
  campaignId?: string | null;
  /** The campaign's name with the post, so an ended or archived one from an older month can still be named; older servers omit it. */
  campaign?: { id: string; name: string } | null;
  /** Who looks after the post; older servers omit it (read as unassigned). */
  owner?: { id: string; name: string | null } | null;
  /** The account its scheduled or published attempt uses; older servers omit it. */
  publishConnectionId?: string | null;
  /** The account a workflow planned it for; older servers omit it. */
  connectionId?: string | null;
  /** A Pinterest Pin's planned board (id and the name kept with it); older servers omit them. */
  plannedBoardId?: string | null;
  plannedBoardName?: string | null;
  /** Catalogue products the post features, and their names (the brand's own); older servers omit them. */
  productIds?: string[];
  products?: { id: string; name: string }[];
  /** The content workflow that planned it (its plan and briefs wait for a person's approval); older servers omit it. */
  workflowId?: string | null;
  /** Blocked after the Creator's two automatic rewrites: a person rewrites or fixes it (NeedsAttention); older servers omit it. */
  needsAttention?: boolean;
  latest: {
    version: number;
    /** The approval's fingerprint of this draft: every decision sends it back, so a draft that changed meanwhile is refused. */
    packageHash: string;
    body: { hook: string; caption: string; hashtags: string[]; slides: string[]; script: string[]; pinTitle: string; altText: string; pinLink?: string; photoKeys?: string[]; youtube?: YouTubeSettings; needsConfirmation?: string[] };
    /** The draft's pictures, signed for an hour; the first is the cover (a studio reel's first scene). */
    photoUrls?: string[];
    byPerson: boolean;
    /** A person wrote these words: the quality check is optional and only advice; older servers omit it. */
    checkOptional?: boolean;
    check: { overall: "PASS" | "WARN" | "BLOCKER"; results: CheckResult[] } | null;
    review: { verdict: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED"; note: string | null } | null;
  } | null;
};

export { useBrandData };

export { LoadFailed };

/**
 * A polled block: a skeleton until the first load, LoadFailed if that failed, then the content. A refresh that fails
 * after a load keeps the content and says so, until a refresh works again. Without children (a list row of its own)
 * it renders only those states. `skeleton`: the content's own shape, with its loading area, instead of the plain bars.
 */
export function LoadGate({
  ready,
  failed,
  what,
  onRetry,
  rows,
  skeleton,
  className,
  children,
}: {
  ready: boolean;
  failed: boolean;
  what: string;
  onRetry: () => void;
  rows?: number;
  skeleton?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  if (!ready) {
    if (skeleton && !failed) return skeleton;
    return <div className={className}>{failed ? <LoadFailed what={what} onRetry={onRetry} /> : <ListSkeleton label={`Loading ${what}`} rows={rows} />}</div>;
  }
  return (
    <>
      {children}
      {failed && (
        <p role="status" className={cn("text-xs text-muted-foreground", className)}>
          Couldn&rsquo;t refresh. Showing the last update.
        </p>
      )}
    </>
  );
}

export { CHANNEL_LABEL, STATUS_LABEL };
export { statusText };
/** Beside a post's step (Track, the opened post): what went wrong with its last publish, else what it waits for. */
export const stepNote = (p: Parameters<typeof stageHint>[0] & { wontGoOut?: string | null }, writing = false): string | null => (p.publishIssue ? PUBLISH_ISSUE[p.publishIssue] : p.wontGoOut ? WONT_GO_OUT : writing ? null : stageHint(p));
const DECISION: Record<Opportunity["decision"], string> = { RECOMMEND: "Recommend", HOLD: "Hold", REJECT: "Reject" };

/* ───────────── Ideas panel ───────────── */

/** `perms`: the person's permissions on this brand (the shell's brandPermissions), here and in the panels below. */
/** Idea id → the first post planned from it (stable, so the shared content poll doesn't re-pick each render). */
export function pickPostByIdea(d: { items?: ContentItem[] }): Map<string, string> {
  const m = new Map<string, string>();
  for (const i of d.items ?? []) if (i.opportunityId && !m.has(i.opportunityId)) m.set(i.opportunityId, i.id);
  return m;
}

export function IdeasPanel({ base, perms, onRunScout, onOpenPosts, onOpenPost, day, visit, onVisit }: { /** The calendar day Plan post starts on. */ day?: string; /** A filter for this visit, held by the caller, instead of the person's own. */ visit?: IdeasVisit; onVisit?: (next: IdeasVisit) => void; base: string; perms: string[]; onRunScout: () => void; onOpenPosts?: () => void; onOpenPost?: (id: string) => void }) {
  // Status and platforms: per brand, outside this component (lib/ideas-filter.ts), so they outlive closing the panel.
  // The server filters and pages (GET opportunities?status&platforms&unassigned&cursor); the counts come from it too.
  const [own, setOwn] = useIdeasFilter(base);
  const filter = visit?.filter ?? own;
  const setFilter = visit ? (next: IdeasFilter) => onVisit?.({ ...visit, filter: next }) : setOwn;
  // Flag `scout-ideas`: the drawer's compact IdeaCard here too (one idea card), else the cards as before.
  const compact = useFeatureOn("scout-ideas");
  // With it, To decide is the drawer's To review, exactly what Scout's card counts; the shortlisted ones have their own choice.
  const listed = useMemo<IdeasFilter>(() => (compact && filter.status === "open" ? { ...filter, status: "review" } : filter), [compact, filter]);
  const ideas = useIdeasPages<Opportunity>(base, listed, perms.includes("agents.read"));
  // An idea's status as just changed here, over the list's rows until the list has read it again.
  const { shown: instant, run: instantly } = useInstant<IdeaStatus>();
  const items = ideas.items;
  const data = useMemo(() => (items && instant.size ? items.map((o) => (instant.has(o.id) ? { ...o, status: instant.get(o.id)!.value } : o)) : items), [items, instant]);
  const setPlatforms = (platforms: string[]) => setFilter({ ...filter, platforms });
  const clearAll = () => setFilter({ status: filter.status, platforms: [] });
  const filterBox = useRef<HTMLDivElement>(null);
  const focusTrigger = useCallback(() => filterBox.current?.querySelector<HTMLElement>("button[aria-haspopup]") ?? null, []);
  // A planned idea links to the post made from it: read from the calendar's own (shared) list, no extra request. With
  // the flag on, the paged rows carry each planned idea's postIds, so the content list isn't polled for it.
  // ponytail: delete with the flag (postByIdea: the rows' postIds replace it).
  const postByIdea = useBrandData(base, "content", pickPostByIdea as (d: never) => Map<string, string>, !!onOpenPost && !compact).data;
  const [error, setError] = useState<string | null>(null);
  // Translate: while on, the shown ideas in the team language (machine translation, display only), until Show original.
  const [translateOn, setTranslateOn] = useState(false);
  const [translations, setTranslations] = useState<Map<string, TranslatedIdea>>(new Map());
  const [translating, setTranslating] = useState(false);
  const shownIds = (data ?? []).map((o) => o.id).join(",");
  useEffect(() => {
    if (!translateOn || !shownIds) return;
    let cancelled = false;
    setTranslating(true);
    translateIdeas(base, shownIds.split(",")).then(
      (m) => !cancelled && setTranslations(m),
      (e: unknown) => {
        if (cancelled) return;
        setTranslateOn(false);
        setError(errorMessage(e, "Couldn't translate the ideas. Try again."));
      },
    ).finally(() => !cancelled && setTranslating(false));
    return () => {
      cancelled = true;
    };
  }, [translateOn, shownIds, base]);
  const translated = translateOn ? translations : null;
  const canDecide = perms.includes("content.create");
  const scoutPrice = useRunPrice(workspaceIdOf(base), "scout");

  // The lifecycle's action body (PATCH { action }); a card its action takes out of this list is hidden at once, one that
  // stays shows its new status at once.
  const hide = ideas.hide;
  const unhide = ideas.unhide;
  const refreshIdeas = ideas.refresh;
  const settled = ideas.settled;
  // Each card's action in flight; a card is free again when its PATCH answers (the list reads again after the burst).
  const [acting, setActing] = useState<ReadonlyMap<string, IdeaActionKey>>(new Map());
  const openAgent = useOpenAgent();
  /** `sent`: the flag-off cards' body. ponytail: delete with the flag. */
  const act = useCallback(async (id: string, body: IdeaActionBody, sent: object = body) => {
    setError(null);
    setActing((m) => new Map(m).set(id, body.action));
    const leaves = leavesList(listed.status, body.action);
    if (leaves) hide([id]);
    const save = () => request(`${base}/opportunities/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(sent) });
    try {
      await (leaves ? save() : instantly(id, IDEA_ACTION_TARGET[body.action], save, settled));
      if (body.action === "shortlist" && compact) toast({ tone: "success", title: shortlistedText(1), action: { label: "Open Planner", onAction: () => openAgent("planner") } });
    } catch (e) {
      if (leaves) unhide([id]);
      setError(errorMessage(e, "Couldn't update that idea. Your role may not allow it."));
    } finally {
      setActing((m) => { const n = new Map(m); n.delete(id); return n; });
      void refreshIdeas();
    }
  }, [base, listed.status, compact, hide, unhide, refreshIdeas, settled, instantly, openAgent]);
  const set = (id: string, status: "NEW" | "SHORTLISTED" | "DISMISSED") => void act(id, { action: status === "NEW" ? "restore" : status === "SHORTLISTED" ? "shortlist" : "dismiss" }, { status });
  const noop = useCallback(() => {}, []);
  // The parent's handlers, read through a ref, so the memoised cards get the same functions on every render.
  const opens = useRef({ onOpenPost, onOpenPosts });
  opens.current = { onOpenPost, onOpenPosts };
  const openPost = useCallback((id: string) => opens.current.onOpenPost?.(id), []);
  const openPosts = useCallback(() => opens.current.onOpenPosts?.(), []);
  const onPlanned = useCallback((id: string) => {
    if (listed.status !== "all") hide([id]);
    void refreshIdeas();
  }, [listed.status, hide, refreshIdeas]);
  const { plan: planPost, dialog: planDialog } = usePlanPost({ base, perms, onOpenPost: openPost, onPlanned, onMoved: refreshIdeas, focusId: "ideas-panel", day });

  // Not while Translate is on: every page loaded would send the ideas shown to the translator again.
  const loadRef = useLoadOnScroll(!translateOn && autoLoadOn(ideas), ideas.loadMore);
  const reveal = useReveal(!data);
  if (!data) return ideas.failed ? <LoadFailed what="ideas" onRetry={ideas.reload} className="p-4" /> : <IdeasLoading />;
  const shown = data;
  // Brand-wide, whatever the filters. Plan posts plans the shortlisted ideas no workflow holds (`free`); the rest wait
  // for their workflow's review, and the line says so rather than counting them.
  const shortlisted = ideas.facets?.shortlisted ?? 0;
  const free = ideas.facets?.shortlistedFree ?? shortlisted;
  const held = shortlisted - free;
  const filtered = filter.platforms.length > 0 || !!filter.product;
  const total = Math.max((ideas.total ?? shown.length) - ideas.hiddenCount, shown.length);
  return (
    <div id="ideas-panel" className={cn("flex flex-col outline-none", reveal)}>
      {planDialog}
      {/* Pinned, so the next step (Plan posts) and the filters stay in view while scrolling the ideas. */}
      <div className="sticky top-0 z-10 flex flex-col gap-2 border-b border-border bg-card px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
            {shortlisted} shortlisted{held > 0 && ` · ${held} waiting in a workflow`}
            {/* Create with agents, its ideas step on the shortlisted ones (the best MAX_WORKFLOW_IDEAS ticked): the plan then
                waits for a review, as every workflow does. Kept mounted with none shortlisted (disabled): the Planner marks
                its ideas planned, and unmounting would close the open workflow dialog just as the plan is ready. */}
            {perms.includes("agents.run") && (
              <PlanWithAgents
                base={base}
                perms={perms}
                source="web-ideas"
                disabled={free === 0}
                label={free <= 1 ? "Plan posts from this idea" : free > MAX_WORKFLOW_IDEAS ? `Plan posts from ${MAX_WORKFLOW_IDEAS} of these ideas` : `Plan posts from these ${free} ideas`}
              />
            )}
            <span>{free > 0 && perms.includes("agents.run") ? "· you choose where they go, and the plan waits for your review before anything is written" : "· shortlist the ideas you like, then plan them into posts"}</span>
          </span>
          <span ref={filterBox} className="flex flex-wrap items-center gap-2">
            {/* Translate is an AI call behind agents.read: a client reviewer doesn't get it. */}
            {shown.length > 0 && perms.includes("agents.read") && (
              <TranslateToggle
                on={translateOn && !translating}
                busy={translating}
                onTranslate={() => (setError(null), setTranslateOn(true))}
                onOriginal={() => setTranslateOn(false)}
              />
            )}
            <PlatformFilter
              options={platformOptions(ideas.facets, filter.platforms)}
              selected={filter.platforms}
              onChange={setPlatforms}
            />
            <SegmentedRadios label="Filter ideas" name="ideas-filter" value={filter.status} onChange={(status) => setFilter({ ...filter, status })} options={[{ value: "open", label: "To decide" }, ...(compact ? [{ value: "shortlisted" as const, label: "Shortlisted" }] : []), { value: "all", label: "All" }]} />
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground tabular-nums">
            {total} {total === 1 ? "idea" : "ideas"}
            {ideas.updating && " · updating…"}
          </span>
          <PlatformChips selected={filter.platforms} onChange={setPlatforms} extra={filter.product ? { label: visit?.productName ?? "Product", onRemove: () => setFilter({ ...filter, product: undefined }), onClearAll: clearAll } : undefined} fallback={focusTrigger} />
        </div>
        <p role="status" className="sr-only">
          {ideas.updating ? "" : ideasAnnouncement(total, shown.length)}
        </p>
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-destructive">{error}</p>}
      {ideas.failed && ideas.updating ? (
        <LoadFailed what="the ideas for these filters" onRetry={ideas.reload} className="px-4 pt-3" />
      ) : ideas.failed ? (
        <p role="status" className="px-4 pt-3 text-xs text-muted-foreground">Couldn&rsquo;t refresh. Showing the last update.</p>
      ) : null}
      {/* A new filter that failed to load: only its error and Try again, not the previous filter's list under its chips. */}
      {ideas.failed && ideas.updating ? null : shown.length === 0 ? (
        filtered ? (
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-sm text-muted-foreground">No ideas match these filters.</p>
            <Button size="sm" variant="secondary" onClick={() => (clearAll(), focusTrigger()?.focus())}>
              Clear all
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3 p-4">
            {ideas.facets?.ideas ? (
              <p className="text-sm text-muted-foreground">{filter.status === "shortlisted" ? "Nothing is shortlisted. Shortlist an idea you like and it waits here." : "No open ideas. Switch to All to see past ones."}</p>
            ) : (
              <EmptyState variant="bare" headingLevel="h3" icon={Compass} title="No ideas yet" description="The Opportunities agent finds what to post about." />
            )}
            {perms.includes("agents.run") && (
              <Button size="sm" variant="secondary" onClick={onRunScout}>
                {withPrice("Get ideas", scoutPrice)}
              </Button>
            )}
          </div>
        )
      ) : (
        <>
          {compact ? (
            <ul aria-busy={ideas.updating} className={cn("flex flex-col gap-2 p-4 transition-opacity motion-reduce:transition-none", ideas.updating && "opacity-60")}>
              {shown.map((o) => (
                <IdeaCard
                  key={o.id}
                  o={o}
                  t={translated?.get(o.id)}
                  canSelect={false}
                  selected={false}
                  onToggle={noop}
                  canDecide={canDecide}
                  // Translate is the panel's one toggle above, not a menu per card.
                  canRead={false}
                  busy={acting.get(o.id) ?? null}
                  onAction={act}
                  onPlan={planPost}
                  translating={false}
                  onTranslate={noop}
                  onShowOriginal={noop}
                  postId={o.status === "PLANNED" && onOpenPost ? (o.postIds?.[0] ?? postByIdea?.get(o.id)) : undefined}
                  onOpenPost={openPost}
                  onOpenPosts={onOpenPosts ? openPosts : undefined}
                />
              ))}
            </ul>
          ) : (
          // ponytail: delete with the flag: the cards before the redesign (flag scout-ideas off), and set() above.
          <ul aria-busy={ideas.updating} className={cn("divide-y divide-border transition-opacity motion-reduce:transition-none", ideas.updating && "opacity-60")}>
            {shown.map((o) => (
              <li key={o.id} className="flex flex-col gap-2 px-4 py-3.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusBadge status={o.decision}>{DECISION[o.decision]}</StatusBadge>
                  {o.timing && <span className="text-muted-foreground">{o.timing}</span>}
                  {o.status !== "NEW" && <span className="rounded-badge border border-border px-2 py-0.5 text-muted-foreground">{o.status === "SHORTLISTED" ? "Shortlisted" : o.status === "PLANNED" ? "Planned" : "Dismissed"}</span>}
                </div>
                <p className="text-sm font-medium">{translated?.get(o.id)?.title ?? o.title}</p>
                <p className="text-sm text-muted-foreground">{translated?.get(o.id)?.summary ?? o.summary}</p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Why: </span>
                  {translated?.get(o.id)?.reason ?? o.reason}
                </p>
                <p className="text-xs text-muted-foreground">{o.channels.map((c) => CHANNEL_LABEL[c] ?? c).join(" · ")}</p>
                {o.sources.length > 0 && (
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {o.sources.flatMap((s) => { const u = safeHttpUrl(s.url); return u ? [{ ...s, u }] : []; }).slice(0, 3).map((s) => (
                      <li key={s.u.href}>
                        <a href={s.u.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 py-0.5 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                          {s.title || s.u.hostname} <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {o.status === "PLANNED" && (postByIdea?.get(o.id) && onOpenPost ? (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" onClick={() => onOpenPost(postByIdea.get(o.id)!)}>Open post</Button>
                  </div>
                ) : onOpenPosts ? (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" variant="secondary" onClick={onOpenPosts}>See them on the calendar</Button>
                  </div>
                ) : null)}
                {o.status !== "PLANNED" && canDecide && (
                  <div className="flex gap-2 pt-1">
                    {o.status === "SHORTLISTED" ? (
                      <>
                        {/* The pinned bar above is the one place to plan: the Planner plans every shortlisted idea in one run. */}
                        <Button size="sm" variant="secondary" onClick={() => set(o.id, "NEW")} disabled={acting.has(o.id)}>
                          Remove from shortlist
                        </Button>
                      </>
                    ) : o.status === "DISMISSED" ? (
                      <Button size="sm" variant="ghost" onClick={() => set(o.id, "NEW")} disabled={acting.has(o.id)}>
                        Undo dismiss
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" onClick={() => set(o.id, "SHORTLISTED")} disabled={acting.has(o.id)}>
                          <Check aria-hidden="true" />
                          Shortlist
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => set(o.id, "DISMISSED")} disabled={acting.has(o.id)}>
                          <X aria-hidden="true" />
                          Dismiss
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          )}
          {ideas.hasMore && (
            <div ref={loadRef} className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span className="tabular-nums">Showing {shown.length} of {total}</span>
              <Button size="sm" variant="secondary" onClick={() => void ideas.loadMore()} disabled={ideas.more === "loading" || ideas.updating}>
                {ideas.more === "loading" ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : null}
                {ideas.more === "loading" ? "Loading…" : "Load more ideas"}
              </Button>
              {ideas.more === "failed" && <span role="alert" className="text-destructive">Couldn&rsquo;t load more ideas. Try again.</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Sent by a post's "Show on calendar" when the calendar is already the page; `detail` is the post's instant. */
const SHOW_ON_CALENDAR = "calendar:show";
const AGENT_NAME: Record<string, string> = { brief: "Brief writer", creator: "Creator", quality: "quality check" };
/** The agents working now, for the calendar's cards and rows. */
const AtWork = createContext<readonly string[]>([]);
const NONE_AT_WORK: readonly string[] = [];
const pickAtWork = (d: { agents: Parameters<typeof agentsAtWork>[0] }) => agentsAtWork(d.agents);
/** From the agents list every panel shares (one request per address), for a role that may read it. */
function useAgentsAtWork(base: string, perms: readonly string[]): readonly string[] {
  return useBrandData(base, "agents", pickAtWork as (d: never) => string[], perms.includes("agents.read")).data ?? NONE_AT_WORK;
}

/* ───────────── Content (calendar) panel ───────────── */

const STATUS_GROUP_LABEL: Record<keyof typeof STATUS_GROUPS, string> = { toWrite: "To write", awaiting: "Awaiting approval", approved: "Approved", scheduled: "Scheduled", published: "Published", rejected: "Rejected" };
const NEED_LABEL = { overdue: "Overdue", blocked: "Blocked", week: "Next 7 days" } as const;
// On demand, so List and Month don't load every platform's renderer (Instagram's imports from this file, too).
const PreviewView = dynamic(() => import("@/components/calendar/preview-view").then((m) => m.PreviewView), { loading: () => <PreviewLoading /> });
const TrackView = dynamic(() => import("@/components/calendar/track-view").then((m) => m.TrackView), { loading: () => <TrackViewLoading /> });
type FilteredAnswer = { items: ContentItem[]; filterProducts?: FilterProduct[] };
// Module-level: useJob restarts its polling when `pick` changes.
const pickFiltered = (d: FilteredAnswer) => d;

/**
 * `selectedId`: the post open in the side peek, which the month marks. `connections`: the brand's connections, for a
 * channel calendar's header (cf_channel set); without them it shows no connection state.
 */
export function ContentPanel(props: ComponentProps<typeof CalendarPanel>) {
  return (
    <AtWork.Provider value={useAgentsAtWork(props.base, props.perms)}>
      <CalendarPanel {...props} />
    </AtWork.Provider>
  );
}

/** List, Month, Preview, Track. One instance for all four (CalendarPanel keeps it in the same place), so its pill glides between them. */
function ViewSwitch({ view, views, onPick }: { view: CalendarView; views: CalendarView[]; onPick: (v: CalendarView) => void }) {
  const { ref, style: pill } = useIndicator<HTMLDivElement>(view, "box");
  return (
    // One height with the toolbar's buttons and selects (32 px); the chosen view carries the --control outline chosen tabs use.
    <div ref={ref} role="tablist" aria-label="Calendar view" className={VIEW_SWITCH}>
      <span aria-hidden="true" className="slide-indicator pointer-events-none absolute left-0 top-0 rounded-inset bg-card ring-1 ring-inset ring-control [--slide-width:250ms]" style={pill} />
      {views.map((v) => (
        <button key={v} role="tab" type="button" aria-selected={view === v} onClick={() => onPick(v)} className={viewTab(view === v, views.length === 2, pill.opacity === 1)}>
          {VIEW_LABEL[v]}
        </button>
      ))}
    </div>
  );
}

function CalendarPanel({ base, perms, me, filter, onFilter, onOpen, selectedId, connections = "hidden", reelsOn = false, onOpenAgent, onOpenIdeas, onDayIdeas = onOpenIdeas, onRetryConnections, onClose, previewOn = false }: { /** The ideas, to plan on the day Preview is on. */ onDayIdeas?: (visit: IdeasVisit) => void; /** Reads `connections` again. */ onRetryConnections?: () => void; /** Closes the open post (asking about unsaved edits first), for a day in Preview without one. */ onClose?: () => void; /** Flag `posteditor`: the day popover links each post to its Post Preview. */ previewOn?: boolean; base: string; perms: string[]; me: string | null; filter: CalendarFilter; onFilter: (f: CalendarFilter) => void; onOpen: (id: string) => void; selectedId?: string | null; connections?: Conns; reelsOn?: boolean; /** The workflow card opens agents and Scout's ideas in this page's peek (else on the Overview). */ onOpenAgent?: (key: string) => void; onOpenIdeas?: () => void }) {
  const pick = useCallback((d: { items: ContentItem[] }) => d.items, []);
  // List, Month, Preview or Track, remembered per browser; read after mount so the server render and the first client render agree.
  // A link's ?at= opens Month for this visit only (set, not saved).
  // The ?at= effect below waits for `viewLoaded`: the saved view lands first, then the link overrides it for the visit.
  const { value: storedView, set: setView, pick: pickView, loaded: viewLoaded } = useStoredChoice<CalendarView>(VIEW_KEY, parseCalendarView, "list");
  // `view=track` in the address (a "Track this idea" link, a shared filter) opens Track whatever this browser keeps.
  const trackOn = useFeatureOn("scout-ideas");
  const several = useFeatureOn("multi-account");
  const params = useSearchParams();
  const trackLink = params.get("view") === "track" && trackOn;
  // `view=list`: the bell's link to several posts, as Month would show one month's only. For the visit, not kept.
  const listLink = params.get("view") === "list";
  // `day` (and `show`) in the address: Preview on that day and post, whatever this browser keeps. Preview names there
  // what it shows, so a refresh, Back or a shared link returns to it.
  const dayNamed = previewOn ? parseDay(params.get("day")) : null;
  const showNamed = dayNamed && parseShow(params.get("show"));
  // Back or Forward to another post while something typed is unsaved: the question is asked first (useGuardedPeekParam),
  // and until it is answered nothing here moves, or what was typed would go with the day it is on.
  const [lastNamed, setLastNamed] = useState({ day: dayNamed, show: showNamed });
  const asking = params.get("post") !== (selectedId ?? null) && getUnsaved().entries.length > 0;
  if (!asking && (lastNamed.day !== dayNamed || lastNamed.show !== showNamed)) setLastNamed({ day: dayNamed, show: showNamed });
  const { day, show } = asking ? lastNamed : { day: dayNamed, show: showNamed };
  // Track doesn't read the calendar's filters, so a link that carries one ("Review approvals") opens List over a kept
  // Track. For the visit, as ?at= does: clearing the filter later doesn't jump back to Track.
  const filtered = storedView === "track" && !!filterToSearch(filter);
  useEffect(() => {
    if (filtered && !trackLink) setView("list");
  }, [filtered, trackLink, setView]);
  const view = offeredView(trackLink ? "track" : day ? "preview" : filtered || listLink ? "list" : storedView, previewOn, trackOn);
  // Track reads its own list.
  const { data, failed, reload } = useBrandData(base, "content", pick as (d: never) => ContentItem[], view !== "track");
  // Every view ends with the workflow card, which mounts only once the posts are read. Its count of ideas to review
  // and its current workflow start here, with them: the card joins these requests, or finds their answers.
  const canReadAgents = perms.includes("agents.read");
  useEffect(() => {
    if (!canReadAgents) return;
    const url = ideasFacetsUrl(base, "review");
    if (sharedResponse(url) === undefined) void fetchShared(url).catch(() => undefined);
    void preloadCurrentWorkflow(base);
  }, [base, canReadAgents]);
  const readAhead = useReadAhead(base, perms);
  const canExport = perms.includes("content.download");
  // The brand's connections when this role reads them: cards name a Facebook Post's Page from them.
  const accounts = connections && typeof connections === "object" ? connections.list : null;
  // Campaign names for the filter, read once (the calendar's poll doesn't carry them); without them the filter just isn't offered.
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [campaignsFailed, setCampaignsFailed] = useState(false);
  // The brand's zone (useBrandZone): the calendar's days, times and Today are in it, as New post and the post panel show
  // them. undefined while it is read (the calendar waits for it); UTC when the brand never set one.
  const brand = useBrandTimes(base);
  const brandZone = brand.zone;
  const zone = brandZone ?? brand.viewer;
  useEffect(() => {
    setCampaignsFailed(false);
    request<{ campaigns: { id: string; name: string }[] }>(`${base}/campaigns`).then((r) => setCampaigns(r.campaigns), () => setCampaignsFailed(true));
  }, [base]);
  // A product filter reads its own list (GET content?product=: any variant of each, the brand's own products only), since
  // the window's 200 rows may not hold a product's posts. The unfiltered read still drives the empty state, the filter
  // options and a channel's counts. Until the filtered list arrives (or if it fails) the window's posts are filtered here
  // (filterItems tests productIds), so the panel and its product dialog never fall back to the loading skeleton.
  const productQuery = filter.product?.length ? `content?product=${encodeURIComponent(filter.product.join(","))}` : null;
  const byProduct = useBrandData(base, productQuery ?? "content", pickFiltered as (d: never) => FilteredAnswer, !!productQuery && view !== "track");
  const served = productQuery ? byProduct.data : null;
  const rows = served ? served.items : data;
  const shown = useMemo(() => (rows ? filterItems(rows, localFilter(filter, served), me, new Date(), zone) : null), [rows, served, filter, me, zone]);
  // Preview's list, for "Also on" and the day workspace: no filter but the product, tested here until its own list is read (or when that fails).
  const listed = useMemo(() => (rows && filter.product?.length && !served ? filterItems(rows, { product: filter.product }, me, new Date(), zone) : (rows ?? undefined)), [rows, served, filter.product, me, zone]);
  // The filter's products by name: picked in this visit, else as the server named them (after a reload of the page).
  const [known, setKnown] = useState<ReadonlyMap<string, PickedProduct>>(new Map());
  const [productOpen, setProductOpen] = useState(false);
  const serverNamed = new Map((byProduct.data?.filterProducts ?? []).map((p) => [p.id, { id: p.id, title: p.name, imageUrl: p.imageUrl, sku: p.sku }]));
  // One without a name keeps its id, so the filter and what is made for it stay right: still being read, or never to come (deleted, another brand's, a failed read).
  const reading = !!productQuery && view !== "track" && !byProduct.data && !byProduct.failed;
  const pickedProducts: CalendarProduct[] = (filter.product ?? []).map((id) => known.get(id) ?? serverNamed.get(id) ?? { id, title: reading ? "Loading product…" : "Unknown product", imageUrl: null, sku: null, unnamed: true });
  // One product goes along into the windows opened here; with several, none is chosen for the person.
  const productPreset = pickedProducts.length === 1 ? pickedProducts[0] : undefined;
  // New post links it, so it gets one the server knows.
  const newPostProduct = productPreset?.unnamed ? undefined : productPreset;
  // The posts of the month last shown in Month, so its channels and campaigns can be filtered on too.
  const [monthItems, setMonthItems] = useState<ContentItem[]>([]);
  // The grid start those posts were read for, so a channel's counts never show one month's posts under another's name.
  const [monthFrom, setMonthFrom] = useState<string | null>(null);
  const reportMonth = useCallback((items: ContentItem[], from: string) => {
    setMonthItems(items);
    setMonthFrom(from);
  }, []);
  useEffect(() => {
    setMonthItems([]);
    setMonthFrom(null);
  }, [base]);
  const router = useRouter();
  // What waited fades in where its skeleton was, once: not again when a view is switched to.
  const [switched, setSwitched] = useState(false);
  // A view was picked here, so the toolbar is on the page.
  const [chose, setChose] = useState(false);
  const waited = useReveal(!data || brandZone === undefined);
  const reveal = switched ? undefined : waited;
  const chooseView = (v: CalendarView) => {
    setSwitched(!!data);
    setChose(true);
    pickView(v);
    // Track's filters leave the address with it, or a reload would bring it back.
    // Track itself is named there, so it opens also while the address has a calendar filter.
    const now = new URLSearchParams(window.location.search).toString();
    const track = trackLink !== (v === "track") || listLink ? withTrack(now, v === "track" ? {} : null) : now;
    // Nor do Preview's day and post stay, which would open it again.
    const next = v === "preview" ? track : withPreviewLink(track, null);
    if (next !== now) navigate(router, `${window.location.pathname}${next ? `?${next}` : ""}`, window.location.pathname, "replace");
  };
  // Month and Preview both read a month and page through months; what is the grid's alone asks for "month".
  const byMonth = view === "month" || view === "preview";
  const viewSwitch = <ViewSwitch view={view} views={viewsOffered(previewOn, trackOn)} onPick={chooseView} />;
  // The month Month shows. It lives here so its name and arrows sit in the toolbar row instead of a row of their own.
  // Until one is picked, today's month in the brand's zone.
  const [picked, setMonth] = useState<{ y: number; m: number } | null>(null);
  const month = picked ?? zoneMonth(new Date(), zone);
  // The day and post the address last named. `own`: Preview wrote them there itself; any other (a link, Back or Forward)
  // moves the month here and the selection in Preview. Adjusted while rendering, so neither shows the old one first.
  const [link, setLink] = useState<PreviewLink & { own: boolean }>({ day: null, show: null, own: false });
  const [linkSeen, setLinkSeen] = useState("");
  if (linkSeen !== `${day}/${show}`) {
    setLinkSeen(`${day}/${show}`);
    if (day !== link.day || show !== link.show) {
      setLink({ day, show, own: false });
      const its = day && monthOfDay(day);
      if (its) setMonth(its);
    }
  }
  const nameShown = useCallback((to: PreviewLink) => {
    setLink({ ...to, own: true });
    // Its month is then the one picked: midnight at a month's end doesn't move the calendar off the day in use.
    const its = to.day && monthOfDay(to.day);
    if (its) setMonth((m) => (m?.y === its.y && m.m === its.m ? m : its));
    navigate(router, `${window.location.pathname}?${withPreviewLink(window.location.search, to)}`, window.location.pathname, "replace");
  }, [router]);
  // A day of another month picked in Preview: as an address that names it.
  const showDay = useCallback((to: string) => {
    setMonth(monthOfDay(to));
    setLink({ day: to, show: null, own: false });
  }, []);
  // Presses of Today: each brings Preview back to the day it opens on, also when the month is already today's.
  const [todayPress, setTodayPress] = useState(0);
  const monthHeadId = useId();
  const channelPillsName = useId();
  const showMonth = (y: number, m: number) => setMonth({ y: new Date(y, m, 1).getFullYear(), m: new Date(y, m, 1).getMonth() });
  // ?at= (a post's "Show on calendar"): Month view on that month, where the open post is highlighted. YYYY-MM, or the
  // post's instant, whose month is taken in the brand's zone once that is known.
  const at = params.get("at");
  // Each ?at= is applied once: a zone that lands or changes later doesn't move a month the person has since paged.
  const atApplied = useRef<string | null>(null);
  // Before the paint, so the saved view never flashes first.
  useLayoutEffect(() => {
    if (!at || !viewLoaded || atApplied.current === at) return;
    // Preview was opened after it: Show on calendar takes the day out of the address.
    if (day) return void (atApplied.current = at);
    const hit = /^(\d{4})-(\d{2})$/.exec(at);
    if (!hit && (brandZone === undefined || Number.isNaN(Date.parse(at)))) return;
    atApplied.current = at;
    setView("month");
    setMonth(hit ? { y: Number(hit[1]), m: Number(hit[2]) - 1 } : zoneMonth(new Date(at), zone));
  }, [at, day, viewLoaded, brandZone, zone, setView]);
  // "Show on calendar" pressed on this page: ?at= may already name that date, so the address alone can't say it was pressed again.
  useEffect(() => {
    const show = (e: Event) => {
      const iso = (e as CustomEvent<string>).detail;
      if (brandZone === undefined || Number.isNaN(Date.parse(iso))) return;
      setSwitched(true);
      setView("month");
      setMonth(zoneMonth(new Date(iso), zone));
    };
    window.addEventListener(SHOW_ON_CALENDAR, show);
    return () => window.removeEventListener(SHOW_ON_CALENDAR, show);
  }, [brandZone, zone, setView]);
  // Opens the new post in the post view, like a calendar row.
  const canCreate = perms.includes("content.create");
  // Track doesn't read the list, which says whether Facebook Reels can be made: there New post asks once it opens.
  const [composing, setComposing] = useState(false);
  const facebookReels = useFacebookReels(base, view === "track" ? composing : undefined);
  // A channel's calendar offers that channel's posts in New post, starting on it.
  const newPostButton = (labelClassName?: string) => <NewPostDialog base={base} canCreate={canCreate} onCreated={onOpen} onOpenChange={setComposing} filter={filter.channel} product={newPostProduct} labelClassName={labelClassName} reelsOn={reelsOn} facebookReels={facebookReels} />;
  const newPost = newPostButton();
  // The posts chain (Planner → Brief writer → Creator → Quality) for this calendar's channel, or every channel, and its
  // campaign filter when the campaigns list names it (one archived or long over plans nothing, so it isn't sent). Keyed
  // by channel so a new channel filter preselects afresh.
  const campaignPreset = campaigns.find((c) => c.id === filter.campaignId);
  const planWithAgents = (label: string, variant: "secondary" | "outline", labelClassName?: string) => <PlanWithAgents key={filter.channel ?? ""} base={base} perms={perms} filter={filter.channel} conns={connections} label={label} variant={variant} labelClassName={labelClassName} campaign={campaignPreset} />;
  // The same wizard, opened from a day in Month or Preview (any day it can start on), starting on that day.
  const [dayAgents, setDayAgents] = useState<{ day: string; channel?: string } | null>(null);
  // Opened by code, so Radix has no button to give focus back to when they close.
  const dayFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  // Below the calendar (owner, 2026-12-14). In Month it gives its height to the weeks in a window under 800 px tall
  // (1280 x 720 fits a six-week month only without it); List and /social still show it there.
  const strip = <AgentWorkflowStrip base={base} perms={perms} filter={filter.channel} conns={connections} onOpenAgent={onOpenAgent} onOpenIdeas={onOpenIdeas} defaultCollapsed={byMonth} className={stripClass(view)} />;
  // Below the toolbar (never inside Month's sticky one), while the business has no time zone: the prompt to set one (its times are then UTC).
  const zoneNotice = <BrandZoneNotice base={base} canSet={canSetZone(perms)} className="mx-4 mt-2 @max-[640px]/cal:mx-2" />;
  // The same dialog, opened from an empty day in Month or Preview, set to that day (newPostTime; a day that is over starts undated).
  const [dayNewPost, setDayNewPost] = useState<{ at: string | null; channel?: string } | null>(null);
  // A zone that can't be read isn't guessed: the calendar's days depend on it.
  const monthFill = useHeightWithCardClosed(month);
  if (brand.failed) return <LoadFailed what="the business's time zone" onRetry={brand.retry} className="p-4" />;
  if (view === "track" && brandZone !== undefined) {
    return (
      <div className="flex flex-1 flex-col @container/cal">
        <div className="flex flex-1 flex-col">
        {/* The other views' toolbar, with nothing in its first two places: the switch then stays the same one, and its pill glides here too. */}
        <div className="px-4 pt-2 @max-[640px]/cal:px-2">
          {null}
          {null}
          <div className="flex flex-wrap items-center gap-2">
            {viewSwitch}
            {null}
            <span className="ml-auto flex items-center gap-2">
              {planWithAgents("Generate with agents", "outline", "@max-[1100px]/cal:sr-only")}{newPost}
            </span>
          </div>
        </div>
        <TrackView base={base} perms={perms} zones={brand.zones} selectedId={selectedId ?? null} onOpen={onOpen} onOpenIdeas={onOpenIdeas} notice={zoneNotice} strip={strip} />
        </div>
      </div>
    );
  }
  // A view picked here before the posts were read: the toolbar stays, so its pill glides, and what is below it waits.
  if (chose && brandZone !== undefined && !failed && (!data || !shown)) {
    return (
      <div className="flex flex-1 flex-col @container/cal">
        <div className="flex flex-1 flex-col">
        <div className="flex flex-col gap-2 border-b border-border px-4 py-2 @max-[640px]/cal:px-2">
          {null}
          {null}
          <div className="flex flex-wrap items-center gap-2">
            {viewSwitch}
            <ToolbarRowBars view={view} />
          </div>
          {view === "list" && <ListFilterBars />}
        </div>
        <ViewLoading view={view} month={month} />
        </div>
      </div>
    );
  }
  if (!data || !shown || brandZone === undefined) return failed ? <LoadFailed what="the calendar" onRetry={reload} className="p-4" /> : <CalendarSkeleton />;
  // A channel's calendar (cf_channel): its header, with counts over what this view has loaded and that range in words.
  // Month counts wait for the shown month's own read; List counts its open posts and the last 30 days of changes.
  const monthName = new Date(month.y, month.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const channelHeader = filter.channel ? (
    <ChannelCalendarHeader
      channel={filter.channel}
      conns={connections}
      counts={byMonth ? (monthFrom === gridRange(monthGrid(month.y, month.m), zone).from ? channelCounts(monthItems, filter.channel, month, zone) : null) : channelCounts(data, filter.channel, undefined, zone)}
      range={byMonth ? `in ${monthName}` : "open posts and the last 30 days"}
      onReset={() => onFilter({ ...filter, channel: undefined })}
      analytics={perms.includes("analytics.read")}
    />
  ) : null;
  // Wave opens this calendar; the channels (each one's connection, next post and approvals) are one press away, also while it's empty.
  const channelsLink = (labelClassName?: string) => (
    <Button asChild size="sm" variant="outline">
      <Link href="/social" title={labelClassName && "Channels"} {...readAhead("/social")}>
        <LayoutList aria-hidden />
        <span className={labelClassName}>Channels</span>
      </Link>
    </Button>
  );
  // Month never shows this: past months come from their own read. The switch stays, so a brand with only old posts gets there.
  if (!data.length && view === "list") {
    return (
      <div className="flex flex-col @container/cal">
        <div className="flex flex-col items-start gap-3 p-4">
        {/* The toolbar's own places, so the switch stays the same one when the view changes. */}
        <div className="flex w-full flex-col gap-3">
          {channelHeader}
          {null}
          <div className="flex flex-wrap items-center gap-2">{viewSwitch}</div>
        </div>
        <AgentWorkflowStrip base={base} perms={perms} filter={filter.channel} conns={connections} onOpenAgent={onOpenAgent} onOpenIdeas={onOpenIdeas} className="w-full" />
        <p className="text-sm text-muted-foreground">Nothing planned yet. Shortlist an idea in Scout, then press Plan post on it in the Planner to choose its channels and dates.</p>
        <div className="flex flex-wrap gap-2">
          {planWithAgents("Plan posts", "secondary")}
          {newPost}
          {channelsLink()}
        </div>
        </div>
      </div>
    );
  }
  // Options from the list (open posts + 30 days) and the month last shown, so an older month's campaign can be picked.
  const used = new Set([...data, ...monthItems].map((i) => i.campaignId));
  // The campaigns list names the live ones; a post's own campaign names one that ended or was archived.
  const named = new Map(campaigns.filter((c) => used.has(c.id)).map((c) => [c.id, c.name]));
  for (const i of [...data, ...monthItems]) if (i.campaign && !named.has(i.campaign.id)) named.set(i.campaign.id, i.campaign.name);
  const campaignOptions = [...named].map(([id, name]) => ({ id, name }));
  // An empty product list is no filter, as an empty select is.
  const set = (patch: Partial<CalendarFilter>) => onFilter(Object.fromEntries(Object.entries({ ...filter, ...patch }).filter(([, v]) => (Array.isArray(v) ? v.length : v))) as CalendarFilter);
  // The channel filter as one pill per network above the calendar (owner, 2026-12-14), not a select in Filters: the same
  // choices, labels and marks (Facebook's posts alone, from an old link, say so beside its pill), one at a time; "All channels" clears it. Scrolls sideways on a narrow panel.
  // Each pill also says when its channel has no working account, from the same states as Preview's Channels column; nothing
  // while the connections aren't known, or aren't this person's to see.
  const channelsNow = connections && typeof connections === "object" ? channelStates(PILL_CHANNELS, connections) : null;
  const pillState = (ch: string) => {
    const s = channelsNow?.find((c) => c.filter === ch);
    return !s || s.kind === "connected" ? {} : { note: s.label, dot: s.kind === "manual" ? undefined : s.kind === "reconnect" ? ("warn" as const) : ("off" as const) };
  };
  const channelPills = (
    <div className={cn("px-4 pt-3 @max-[640px]/cal:px-2", reveal)}>
      <SegmentedRadios label="Channel" name={channelPillsName} size="sm" scrollable value={filter.channel ?? ""} onChange={(v) => set({ channel: v || undefined })} options={[{ value: "", label: "All channels" }, ...pillChannels(filter.channel).map((ch) => ({ value: ch, label: PILL_LABEL[ch] ?? (ch === "FACEBOOK_POST" ? "Facebook posts" : channelLabel(ch)), icon: channelIcon(ch), ...pillState(ch) }))]} />
    </div>
  );
  // Clearing the filters keeps the channel: its pills sit apart from them and it isn't in their count.
  const clearFilters = () => onFilter(filter.channel ? { channel: filter.channel } : {});
  const productText = !pickedProducts.length ? "Any product" : productPreset ? (productPreset.unnamed ? productPreset.title : `Product: ${productName(productPreset.title)}`) : `${pickedProducts.length} products`;
  // The products' picker in a dialog of its own: opened from the Filters popover too, which closes on a press outside it.
  const productDialog = (
    <Dialog open={productOpen} onOpenChange={setProductOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>Show posts about these products</DialogTitle>
        <ProductPicker
          base={base}
          value={pickedProducts}
          max={MAX_FILTER_PRODUCTS}
          fullNote="the most the calendar filters by"
          onChange={(next) => {
            setKnown((m) => new Map([...m, ...next.filter((p) => !("unnamed" in p)).map((p) => [p.id, p] as const)]));
            set({ product: next.map((p) => p.id) });
          }}
        />
        <div className="flex justify-end gap-2">
          {pickedProducts.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => set({ product: undefined })}>
              Any product
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => setProductOpen(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
  // 16 px text on touch screens, so focusing a select doesn't zoom the page.
  const filterCount = activeFilterCount(filter);
  // The filter dropdowns: in the toolbar on a wide panel (`wide`), in the Filters popover otherwise, filling its width.
  const filterControls = (wide: boolean) => {
    return (
      <>
        <FilterSelect label="Status" fill={!wide} value={filter.status ?? ""} onChange={(v) => set({ status: (v || undefined) as CalendarFilter["status"] })} options={[{ value: "", label: "Any status" }, ...(Object.keys(STATUS_GROUPS) as (keyof typeof STATUS_GROUPS)[]).map((g) => ({ value: g, label: STATUS_GROUP_LABEL[g] }))]} />
        <FilterSelect label="Agent stage" fill={!wide} value={filter.stage ?? ""} onChange={(v) => set({ stage: (v || undefined) as CalendarFilter["stage"] })} options={[{ value: "", label: "Any stage" }, ...POST_STAGES.map((st) => ({ value: st, label: POST_STAGE_LABEL[st] }))]} />
        <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => setProductOpen(true)} className={cn("max-w-56", !wide && "w-full max-w-none justify-start")}>
          <Package aria-hidden="true" />
          <span className="truncate">{productText}</span>
        </Button>
        {(campaignOptions.length > 0 || filter.campaignId) && (
          <FilterSelect
            label="Campaign"
            fill={!wide}
            value={filter.campaignId ?? ""}
            onChange={(v) => set({ campaignId: v || undefined })}
            options={[
              { value: "", label: "Any campaign" },
              ...campaignOptions.map((o) => ({ value: o.id, label: o.name })),
              ...(filter.campaignId && !campaignOptions.some((o) => o.id === filter.campaignId) ? [{ value: filter.campaignId, label: "This campaign" }] : []),
            ]}
          />
        )}
        {campaignsFailed && <p className="text-xs text-muted-foreground">Couldn&rsquo;t load campaigns.</p>}
        <FilterSelect label="Owner" fill={!wide} value={filter.owner ?? ""} onChange={(v) => set({ owner: (v || undefined) as CalendarFilter["owner"] })} options={[{ value: "", label: "Anyone" }, ...(me || filter.owner === "me" ? [{ value: "me", label: "Mine", disabled: !me }] : []), { value: "none", label: "Unassigned" }]} />
        <FilterSelect label="Needs action" fill={!wide} value={filter.need ?? ""} onChange={(v) => set({ need: (v || undefined) as CalendarFilter["need"] })} options={[{ value: "", label: "Any action" }, ...(Object.keys(NEED_LABEL) as (keyof typeof NEED_LABEL)[]).map((n) => ({ value: n, label: NEED_LABEL[n] }))]} />
      </>
    );
  };
  const monthNav = (
    // On a narrow panel it takes a row of its own under the buttons. On a wide panel the heading keeps one width so the arrows don't move.
    <div className="flex items-center gap-1 @max-[640px]/cal:order-last @max-[640px]/cal:w-full">
      <h2 id={monthHeadId} aria-live="polite" className="mx-1 text-base font-semibold tracking-tight tabular-nums @min-[900px]/cal:min-w-40 @max-[640px]/cal:mr-auto">
        {monthName}
      </h2>
      <Button size="sm" variant="ghost" className="w-8 px-0 pointer-coarse:w-11" aria-label="Previous month" onClick={() => showMonth(month.y, month.m - 1)}>
        <ChevronLeft aria-hidden className="size-4" />
      </Button>
      <Button size="sm" variant="ghost" className="w-8 px-0 pointer-coarse:w-11" aria-label="Next month" onClick={() => showMonth(month.y, month.m + 1)}>
        <ChevronRight aria-hidden className="size-4" />
      </Button>
      <Button size="sm" variant="outline" onClick={() => { setMonth(zoneMonth(new Date(), zone)); setTodayPress((n) => n + 1); }}>
        Today
      </Button>
    </div>
  );
  // Two rows (owner's spec). The first: view, month and its arrows and Today (in Month), then Channels, Export and New post at the
  // right. The second (List only): the filter selects, once the panel is 960 px wide (all of them and Clear filters take
  // about 920 px, so they never wrap); under that they fold into a Filters button in the first row and the second row
  // goes. Month always folds them, so its toolbar is one row and the weeks get that height. Export and Generate with
  // agents show their icons only under 1100 px (the row then fits with Filters at 1440 px), Channels its icon under 800 px, Filters under 720 px.
  // In Month the toolbar sticks to the top of the scrolling page (a short window scrolls under the calendar), on the
  // card's white so nothing shows through. Not in List, whose day headings stick to the same top.
  // Month's toolbar sticks flush to the top of the scrolling page (minus its padding), so nothing scrolls into view above it.
  const filters = (
    <div className={cn("relative flex flex-col gap-2 border-b border-border px-4 py-2 @max-[640px]/cal:px-2", view === "month" && "sticky -top-4 z-10 rounded-t-card bg-card sm:-top-6", reveal)}>
      {channelHeader}
      {/* Here, in the toolbar every view shares, so switching between the list, "no match" and Month never remounts it. */}
      {productDialog}
      <div className="flex flex-wrap items-center gap-2">
        {viewSwitch}
        {byMonth && monthNav}
        <span className="ml-auto flex items-center gap-2">
          <span className={cn("@min-[480px]/cal:relative", !byMonth && "@min-[960px]/cal:hidden")}>
            <FiltersMenu count={filterCount} onClear={clearFilters} labelClassName="@max-[720px]/cal:sr-only">
              {filterControls(false)}
            </FiltersMenu>
          </span>
          {/* With the month's name and arrows in the row, and Preview in the switch, it needs the room sooner (one row at 1440 px beside the chat). */}
          {channelsLink(byMonth && previewOn ? "@max-[900px]/cal:sr-only" : "@max-[800px]/cal:sr-only")}
          {/* A channel's calendar exports that channel (or group) only, and its file says which. */}
          {canExport && <ExportCsvButton url={`${base}/content/export${filter.channel ? `?channel=${encodeURIComponent(filter.channel)}` : ""}`} filename={`calendar-${filter.channel ? `${channelSlug(filter.channel)}-` : ""}${zoneDay(new Date(), zone)}.csv`} labelClassName="@max-[1100px]/cal:sr-only" />}
          {/* Icon only on a narrow panel, as Export, so the row's buttons keep to one line. */}
          {/* Each steps aside while Preview's day workspace shows its own under the date (day-planner.tsx, data-own). */}
          <span className="contents group-has-[[data-own=agents]]/cal:hidden">{planWithAgents("Generate with agents", "outline", "@max-[1100px]/cal:sr-only")}</span>
          {/* Icon only too on a 320 px phone, where its label put the row past the card's edge. */}
          <span className="contents group-has-[[data-own=new]]/cal:hidden">{newPostButton("@max-[310px]/cal:sr-only")}</span>
        </span>
      </div>
      {!byMonth && (
      <div role="group" aria-label="Filter posts" className="hidden flex-wrap items-center gap-2 @min-[960px]/cal:flex">
        {filterControls(true)}
        {filterCount > 0 && (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>
      )}
    </div>
  );
  const undated = shown.filter((i) => !i.scheduledFor);
  // `channel`: one channel's own Plan in Preview, instead of the filter.
  const newPostOn = canCreate ? (d: string, channel?: string) => {
    dayFocus.current = rememberFocus(PREVIEW_DAY);
    setDayNewPost({ at: newPostTime(d, new Date(), zone), channel });
  } : undefined;
  const agentsOn = perms.includes("agents.run") ? (d: string, channel?: string) => {
    dayFocus.current = rememberFocus(PREVIEW_DAY);
    setDayAgents({ day: d, channel });
  } : undefined;
  const dayDialogs = (
    <>
      <PlanWithAgents base={base} perms={perms} filter={dayAgents?.channel ?? filter.channel} conns={connections} campaign={campaignPreset} product={productPreset} date={dayAgents?.day} open={!!dayAgents} onOpenChange={(o) => { if (o) return; setDayAgents(null); dayFocus.current?.(); }} />
      <NewPostDialog base={base} canCreate={canCreate} onCreated={onOpen} open={!!dayNewPost} onOpenChange={(o) => { if (o) return; setDayNewPost(null); dayFocus.current?.(); }} at={dayNewPost?.at ?? undefined} atZone={zone} filter={dayNewPost?.channel ?? filter.channel} product={newPostProduct} reelsOn={reelsOn} facebookReels={facebookReels} />
    </>
  );
  if (view === "month") {
    return (
      // A column that fills the card, so the month grid can take the height that is left.
      <div className="flex flex-1 flex-col @container/cal">
        {/* Owner 2026-12-14: opening the workflow card below must not squeeze the grid, so the grid's column keeps the
            height it has with the card closed (useHeightWithCardClosed) and the card opens below it, the page scrolling instead. */}
        <div ref={monthFill} className="flex flex-1 flex-col">
        {filters}
        {zoneNotice}
        {channelPills}
        <MonthView
          previewOn={previewOn}
          base={base}
          filter={filter}
          me={me}
          month={month}
          zones={brand.zones}
          headId={monthHeadId}
          undated={undated}
          onOpen={onOpen}
          selectedId={selectedId ?? null}
          accounts={accounts}
          onItems={reportMonth}
          onNewPost={newPostOn}
          onAgents={agentsOn}
        />
        </div>
        <div>{strip}</div>
        {dayDialogs}
      </div>
    );
  }
  if (view === "preview") {
    return (
      <div className="group/cal @container/cal">
        {/* A box as Month has, here and in the list: the toolbar then stays the same one, and its view pill glides. */}
        <div>
        {filters}
        {zoneNotice}
        {channelPills}
        <PreviewView base={base} filter={filter} me={me} month={month} zones={brand.zones} undated={undated} list={listed} openId={selectedId ?? null} onOpen={onOpen} onItems={reportMonth} onClearFilters={() => onFilter({})} newPost={canCreate && newPost} todayPress={todayPress} canApprove={perms.includes("content.approve")} link={link} onShown={nameShown} onClose={onClose} onOtherMonth={showDay} planner={{ perms, conns: connections, channels: channelsNow, product: productPreset, onNewPost: newPostOn, onAgents: agentsOn, onOpenIdeas: onDayIdeas, onRetryConns: onRetryConnections }} />
        </div>
        {strip}
        {/* Room to scroll the last row's button out from under the floating chat button. */}
        <div aria-hidden className="h-16 @min-[800px]/cal:hidden" />
        {dayDialogs}
      </div>
    );
  }
  if (!shown.length) {
    return (
      <div className="@container/cal">
        <div>
        {filters}
        {zoneNotice}
        {channelPills}
        <div className="flex flex-col items-start gap-3 p-4">
          <p className="text-sm text-muted-foreground">No posts match these filters</p>
          <Button size="sm" variant="secondary" onClick={() => onFilter({})}>
            Clear filters
          </Button>
        </div>
        </div>
        {strip}
      </div>
    );
  }
  // Grouped by the date in the brand's zone (else the browser's), not the UTC one.
  const groups = groupByDay(shown, zone);
  return (
    <div className="@container/cal">
      <div>
      {filters}
      {zoneNotice}
      {channelPills}
      <ol className={cn("flex flex-col", reveal)}>
        {[...groups].map(([k, list]) => (
          <li key={k}>
            <p className="sticky top-0 z-[1] bg-background/95 px-4 py-1 text-xs font-semibold text-muted-foreground backdrop-blur">{k === "unscheduled" ? "No date" : shortDay(list[0].scheduledFor!, zone)}</p>
            <ul className="divide-y divide-border">
              {list.map((i) => {
                // The brand's time beside the channel; the viewer's own under them (the 9rem column has no room beside).
                const time = i.scheduledFor ? shortTime(i.scheduledFor, zone) : null;
                const yours = i.scheduledFor && time ? yourTime(i.scheduledFor, brand.zones) : null;
                const d = postCardDetails(i, accounts, several);
                return (
                  <li key={i.id}>
                    <button type="button" onClick={() => onOpen(i.id)} className="flex min-h-11 w-full items-center gap-3 px-4 py-1.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                      {isStoryChannel(i.channel) ? (
                        d.thumb ? <PostThumb url={d.thumb} className="aspect-[9/16] w-6 shrink-0 rounded bg-muted object-cover" /> : <span aria-hidden className="aspect-[9/16] w-6 shrink-0 rounded bg-muted" />
                      ) : (
                        d.thumb && <PostThumb url={d.thumb} className="size-8 shrink-0 rounded bg-muted object-cover" />
                      )}
                      {/* One line on a wide panel (time and channel, title, owner, status); three on a narrow one (time,
                          channel and status; the title, wrapping; the owner). Grid placement keeps one reading order. */}
                      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 @min-[640px]/cal:grid-cols-[9rem_minmax(0,1fr)_fit-content(35%)_auto]">
                        <span className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                          {time && <span className="shrink-0 tabular-nums">{time}</span>}
                          <span className="min-w-0 flex-1 truncate">{channelText(i)}</span>
                          {yours && <span className="basis-full tabular-nums text-xs">{yours}</span>}
                        </span>
                        <span title={i.title} className="col-span-2 row-start-2 text-sm @min-[640px]/cal:col-span-1 @min-[640px]/cal:col-start-2 @min-[640px]/cal:row-start-1 @min-[640px]/cal:truncate">
                          {i.title}
                        </span>
                        <span className="col-span-2 row-start-3 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground @min-[640px]/cal:col-span-1 @min-[640px]/cal:col-start-3 @min-[640px]/cal:row-start-1">
                          <span className="truncate">{[ownerLabel(i.owner), productLabel(i.products), stageHint(i), postCardLine({ ...d, format: null })].filter(Boolean).join(" · ")}</span>
                          {i.byHand && i.scheduledFor && <span className="shrink-0 font-medium text-foreground">&middot; Post by hand {brand.fmt(i.scheduledFor, "full")}</span>}
                        </span>
                        <span className="col-start-2 row-start-1 justify-self-end @min-[640px]/cal:col-start-4">
                          <PostStatus item={i} />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      </div>
      {strip}
    </div>
  );
}

/**
 * The Filters button for a panel too narrow for the selects: it shows how many filters are on and opens them in a
 * popover. Focus moves to the first select on open; Esc or Done closes it and gives focus back to the button, and a
 * press outside closes it. Under 480 px it spans the toolbar (its wrapper isn't positioned there), else it opens under the
 * button, lined up with its right edge (the button sits at the toolbar's right end).
 */
function FiltersMenu({ count, onClear, labelClassName, children }: { count: number; onClear: () => void; /** e.g. sr-only on a narrow toolbar, leaving the icon. */ labelClassName?: string; children: ReactNode }) {
  const [state, setState] = useMenuState();
  const open = state === "open";
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("select, button")?.focus();
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      // A filter's open menu is portalled to the body: a press in it is still a press inside the popover.
      if ((t as Element).closest?.("[role=menu]")) return;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) setState("closing");
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open, setState]);
  /** `motion`: closed with the pointer. */
  const close = (motion = false) => {
    setState(motion ? "closing" : "closed");
    btn.current?.focus();
  };
  return (
    <>
      <Button ref={btn} size="sm" variant="outline" aria-expanded={open} aria-controls={id} onClick={(e) => setState(!open ? "open" : e.detail ? "closing" : "closed")}>
        <SlidersHorizontal aria-hidden="true" />
        <span className={labelClassName}>Filters</span>
        {count > 0 && (
          <span className="rounded-badge bg-foreground px-1.5 text-xs leading-5 text-background tabular-nums">
            {count}
            <span className="sr-only"> on</span>
          </span>
        )}
      </Button>
      {state !== "closed" && (
        <div
          ref={box}
          id={id}
          role="group"
          data-state={open ? "open" : "closed"}
          aria-label="Filter posts"
          onKeyDown={(e) => {
            // Esc in a filter's menu closes that menu only (React passes its keys up through the portal).
            if (e.key !== "Escape" || (e.target as Element).closest("[role=menu]")) return;
            e.preventDefault();
            close();
          }}
          className="menu-motion origin-top-right absolute left-2 right-2 top-full z-30 mt-1 flex flex-col gap-2 rounded-2xl border border-border bg-popover p-3 text-popover-foreground shadow-lg @min-[480px]/cal:left-auto @min-[480px]/cal:right-0 @min-[480px]/cal:w-72"
        >
          {children}
          <div className="flex justify-end gap-2 pt-1">
            {count > 0 && (
              <Button size="sm" variant="ghost" onClick={onClear}>
                Clear filters
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={(e) => close(e.detail > 0)}>
              Done
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * One post as a month card (CalendarCard): the channel's icon, the stage, the time and the format above the title when
 * stacked; the icon and the stage's tiny form before it on one line (the time left to the tooltip). The full time,
 * title, channel and status are its tooltip and accessible name.
 */
function PostCard({ item, accounts, onOpen, form = "compact", selected = false, zones }: { item: ContentItem; accounts: readonly Connection[] | null; onOpen: (id: string) => void; form?: CardForm; selected?: boolean; zones: Zones }) {
  const time = item.scheduledFor ? shortTime(item.scheduledFor, zones.brand) : null;
  // The card has room for the brand's time only: the viewer's own goes in the tooltip and accessible name.
  const yours = item.scheduledFor && time ? yourTime(item.scheduledFor, zones) : null;
  const channel = channelText(item);
  const Icon = channelIcon(item.channel);
  const status = statusText(item); // once per card: the tooltip and the accessible name both use it
  const d = postCardDetails(item, accounts, useFeatureOn("multi-account"));
  // The channel's label already names an Instagram format; the line adds a carousel's pictures, a pin's board and where it leads, or a Facebook Post's Page.
  const extra = postCardLine({ ...d, format: null });
  // The stage on a stacked card's top line (owner's call: the stage shows, the product goes in the tooltip); the product
  // and the agent it waits for in the tooltip and accessible name. No new line: the card heights feed dayCards.
  const product = productLabel(item.products);
  const hint = stageHint(item);
  const stage = postStage(item);
  const doing = agentDoing(item, useContext(AtWork));
  // Booked and not going out: "Scheduled" would say otherwise.
  const held = item.wontGoOut ? WONT_GO_OUT : null;
  const spinner = doing && <LoaderCircle className="mr-0.5 inline size-3 animate-spin motion-reduce:animate-none" />;
  const thumb = useStableSignedUrl(d.thumb);
  return (
    <CalendarCard
      form={form}
      tone={toneOf(badgeStatus(item))}
      selected={selected}
      about={[`${time ? `${time}${yours ? ` (${yours})` : ""} · ` : ""}${item.title}`, channel, extra, product, status, doing ?? hint].filter(Boolean).join(" · ")}
      onClick={() => onOpen(item.id)}
      media={thumb}
      top={
        // The stage first and whole: its words when the line has room (120 px), else its tiny form. The line is one
        // 12 px row that wraps out of sight, so the time and the format drop whole, never cut, when they don't fit after it.
        <span aria-hidden className="@container/top flex h-3 min-w-0 flex-wrap items-center gap-x-1 overflow-hidden text-xs leading-3 text-muted-foreground">
          <Icon className="size-3 shrink-0" />
          {stage && (
            <span data-card-stage className="max-w-full shrink-0 truncate">
              <span className="hidden @min-[120px]/top:inline">{spinner}{doing ?? held ?? POST_STAGE_SHORT[stage]}</span>
              <span className="@min-[120px]/top:hidden">{spinner}{doing ? "Working" : held ?? POST_STAGE_TINY[stage]}</span>
            </span>
          )}
          {time && <span className="shrink-0 tabular-nums">{stage && <>&middot; </>}{time}</span>}
          {d.format && <span className="shrink-0">&middot; {d.format}</span>}
          {d.account && <span className="max-w-full shrink-0 truncate">&middot; {d.account}</span>}
        </span>
      }
      // The stage's tiny form (the owner's call): on a "line" card in its own small row above the title (CalendarCard),
      // so the title has the card's width; on a "compact" one before the title, the title cut after it. In a day cell
      // under 140 px the stage stands in for the channel's icon (in the tooltip).
      lead={
        <span aria-hidden className="flex max-w-full shrink-0 items-center gap-1 text-muted-foreground">
          <Icon className={cn("size-3 shrink-0", stage && "@max-[139px]/cell:hidden")} />
          {stage && <span data-card-stage className="truncate">{spinner}{doing ? "Working" : held ?? POST_STAGE_TINY[stage]}</span>}
        </span>
      }
      title={item.title}
    />
  );
}

/** A post's status in a row: what an agent is doing for it right now, with a spinner, else its status. */
function PostStatus({ item }: { item: ContentItem }) {
  const doing = agentDoing(item, useContext(AtWork));
  return (
    <StatusBadge quiet status={badgeStatus(item)}>
      {doing && <LoaderCircle aria-hidden className="mr-1 inline size-3 animate-spin motion-reduce:animate-none" />}
      {doing ?? statusText(item)}
    </StatusBadge>
  );
}

/** A day's posts, each a row (time and channel, status, title) that opens the post: the day popover's list and the narrow month's agenda. */
function DayPosts({ posts, accounts, onPick, zones, previewOn = false }: { posts: ContentItem[]; accounts: readonly Connection[] | null; onPick: (id: string) => void; zones: Zones; /** A Preview link beside each post with a draft (the Post Preview page). */ previewOn?: boolean }) {
  const several = useFeatureOn("multi-account");
  if (!posts.length) return null;
  return (
    <ul className="flex flex-col">
      {posts.map((i) => {
        const time = cellTime(i.scheduledFor, zones);
        const details = postCardDetails(i, accounts, several);
        return (
          <DayRow
            key={i.id}
            onClick={() => onPick(i.id)}
            thumb={details.thumb ? <PostThumb url={details.thumb} className="size-10 shrink-0 rounded bg-muted object-cover" /> : <span aria-hidden className="size-10 shrink-0 rounded bg-muted" />}
            meta={
              <>
                {time && <span className="tabular-nums">{time} &middot; </span>}
                {[channelText(i), productLabel(i.products), stageHint(i), postCardLine({ ...details, format: null }), pictureState(i.channel, CHANNEL_PROVIDER[i.channel] ?? null, i.latest?.body.photoKeys)].filter(Boolean).join(" · ")}
              </>
            }
            status={<PostStatus item={i} />}
            title={i.title}
            trailing={previewOn && i.latest ? (
              <PreviewLink id={i.id} channel={i.channel} title={i.title} className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" />
            ) : undefined}
          />
        );
      })}
    </ul>
  );
}

/**
 * The calendar as a month grid (MonthGrid); the toolbar holds its month name and arrows. Dated posts come from their own
 * read of the grid's dates (?from&to, so past months show); undated ones are the list's. The same filters apply. A day
 * opens a popover (wide) or the agenda (narrow) listing its posts as DayPosts rows; an empty day offers New post.
 */
function MonthView({ base, filter, me, month, zones, headId, undated, onOpen, selectedId, accounts, onItems, onNewPost, onAgents, previewOn = false }: { previewOn?: boolean; base: string; filter: CalendarFilter; me: string | null; month: { y: number; m: number }; zones: Zones; headId: string; undated: ContentItem[]; onOpen: (id: string) => void; selectedId: string | null; accounts: readonly Connection[] | null; onItems: (items: ContentItem[], from: string) => void; onNewPost?: (day: string) => void; onAgents?: (day: string) => void }) {
  const zone = zones.brand;
  const today = zoneDay(new Date(), zone);
  const { data, byDay, failed, reload } = useMonthPosts({ base, filter, me, month, zone, onItems });
  const reveal = useReveal(!data);
  return (
    <MonthGrid
      month={month}
      today={today}
      headId={headId}
      byDay={byDay}
      idOf={postId}
      selectedId={selectedId}
      onOpen={onOpen}
      card={(i, form, selected) => <PostCard item={i} accounts={accounts} onOpen={onOpen} form={form} selected={selected} zones={zones} />}
      dayList={(posts, onPick) => <DayPosts posts={posts} accounts={accounts} onPick={onPick} zones={zones} previewOn={previewOn} />}
      summary={(i) => postSummary(i, zones)}
      tone={postTone}
      noun={POST_NOUN}
      emptyMonth="Nothing planned this month"
      newItem={onNewPost && { label: "New post", onNew: onNewPost }}
      dayAction={onAgents && { label: "Create with agents", icon: <Sparkles aria-hidden="true" />, onNew: onAgents, offered: (day) => agentsOfferedOn(day, today, zone) }}
      loaded={!!data}
      gate={(children) => (
        <LoadGate ready={!!data} failed={failed} what="this month" onRetry={reload} skeleton={<MonthLoading month={month} />}>
          {/* The same column as the grid's own box around it, so the weeks keep their height. */}
          <div className={cn("flex flex-1 flex-col gap-1.5", reveal)}>{children}</div>
        </LoadGate>
      )}
      // The undated posts behind one "No date" button above the grid (its list opens over the grid), so the weeks keep the height.
      top={
        undated.length > 0 && (
          <div className="flex text-xs @max-[640px]/cal:px-1">
            <UndatedPosts posts={undated} accounts={accounts} onOpen={onOpen} selectedId={selectedId} zones={zones} />
          </div>
        )
      }
      notes={data?.truncated && <p className="text-xs text-muted-foreground">Showing the first 500 posts of this range</p>}
      footer={<MonthLegend />}
    />
  );
}

/**
 * Month's posts with no date, behind one "No date · N" button: it opens them as a day's popover lists them (DayPosts,
 * each row a tab stop) in a panel over the grid, so they take one short line however many there are. Focus moves to the
 * first row on open; Esc gives it back to the button; the button, a press outside or picking a post closes it. The
 * button is marked while the open post is one of them.
 */
function UndatedPosts({ posts, accounts, onOpen, selectedId, zones }: { posts: ContentItem[]; accounts: readonly Connection[] | null; onOpen: (id: string) => void; selectedId: string | null; zones: Zones }) {
  const [state, setState] = useMenuState();
  const open = state === "open";
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("button")?.focus();
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) setState("closing");
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open, setState]);
  const selected = !!selectedId && posts.some((i) => i.id === selectedId);
  return (
    <span className="relative shrink-0">
      <Button
        ref={btn}
        size="sm"
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        aria-current={selected ? "true" : undefined}
        onClick={(e) => setState(!open ? "open" : e.detail ? "closing" : "closed")}
        className={cn("h-5 gap-1 px-1.5 text-xs font-medium text-foreground", selected && "bg-accent ring-1 ring-foreground")}
      >
        No date &middot; {posts.length}
        <ChevronDown aria-hidden className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </Button>
      {state !== "closed" && (
        <div
          ref={box}
          id={id}
          role="group"
          data-state={open ? "open" : "closed"}
          aria-label="Posts with no date"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            setState("closed");
            btn.current?.focus();
          }}
          className="menu-motion origin-top-left absolute left-0 top-full z-20 mt-1 max-h-80 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          <DayPosts
            posts={posts}
            accounts={accounts}
            zones={zones}
            onPick={(id) => {
              setState("closing");
              onOpen(id);
            }}
          />
        </div>
      )}
    </span>
  );
}

const postId = (i: ContentItem) => i.id;
const postTone = (i: ContentItem) => toneOf(badgeStatus(i));
const postSummary = (i: ContentItem, zones: Zones) => ({ title: i.title, time: cellTime(i.scheduledFor, zones), status: statusText(i) });
/** A post's time on a day row: the brand's ("14:30"), the viewer's own beside it when it differs; null at midnight or undated. */
const cellTime = (iso: string | null, zones: Zones) => {
  const time = iso ? shortTime(iso, zones.brand) : null;
  const yours = iso && time ? yourTime(iso, zones) : null;
  return time && yours ? `${time} (${yours})` : time;
};

/* ───────────── Centre: one post ───────────── */

/**
 * What moves this post forward, and which agent does it. Approval and publishing live in the release panel. A YouTube
 * post is never the Creator's (its video and settings are the person's): it is fixed by editing it. Nor is a reel
 * planned by hand, which the Brief writer leaves alone too: its caption comes first, then its video (`noVideo`: the
 * saved draft has none), as the picker only shows on a saved draft. The check waits for the video, which makes a new draft.
 */
type Step = { text: string; agent?: { key: string; label: string }; edit?: string; video?: boolean };
/** A Facebook Reel without its video. The whole rule: its clip may have been left out for its length, its shape or its size. */
const FACEBOOK_REEL_WAITS = "Draft: needs an upright (9:16) clip of 3 to 90 seconds";
function nextStep(i: ContentItem, noVideo: boolean): Step | null {
  const step = agentStep(i);
  if (isHandReel(i) && (i.status === "PLANNED" || i.status === "BRIEF_READY")) return { text: "Write the caption, then add your video. The agents don't make reels.", edit: "Write the caption" };
  if (isHandReel(i) && noVideo && i.latest && EDITABLE.includes(i.status))
    return step?.edit && !onlyVideoMissing(i) ? { text: `${step.text} It also needs your video.`, edit: step.edit, video: true } : i.channel === "FACEBOOK_REEL" ? { text: i.latest.checkOptional ? FACEBOOK_REEL_WAITS : `${FACEBOOK_REEL_WAITS}. It is checked again with the video, then goes to approval.`, video: true } : { text: i.latest.checkOptional ? "Next: add your video. Then it can be approved." : "Next: add your video. It is checked again with the video, then goes to approval.", video: true };
  if (isHandReel(i) && step?.agent?.key === "creator") return { text: step.text, edit: step.edit };
  // No one can edit a Facebook story by hand yet; once rejected or blocked, not even "ask for changes" reaches it.
  if (i.channel === "FACEBOOK_STORY" && step?.edit)
    return i.status === "REJECTED" || i.status === "BLOCKED" ? { text: i.status === "REJECTED" ? "The approver rejected this story." : "This story is blocked.", edit: "Delete this copy, then copy the Instagram story again." } : { ...step, edit: storyEditText(i.channel, changesAsked(i)) };
  return step?.agent?.key === "creator" && i.channel === "YOUTUBE_VIDEO" ? { text: step.text, edit: step.edit } : step;
}
const changesAsked = (i: ContentItem) => i.latest?.review?.verdict === "CHANGES_REQUESTED";
const FACEBOOK_REEL_TO_MAKE = "Also for Facebook: its Facebook Reel isn’t made yet.";
/** The quality check's only blocker is the missing video (the server's "Video" check): nothing in the draft to fix. */
const onlyVideoMissing = (i: ContentItem) => {
  const blockers = blockingFindings(i.latest?.check?.results ?? []);
  return i.status === "DRAFT_REVIEW" && !i.latest?.review && blockers.length > 0 && blockers.every((r) => r.check === "Video");
};
function agentStep(i: ContentItem): Step | null {
  const l = i.latest;
  if (i.status === "PLANNED") return { text: "Next: the Brief writer turns this plan into a production brief.", agent: { key: "brief", label: "Write the brief" }, edit: "Skip it and write the draft" };
  if (i.status === "BRIEF_READY") return { text: "Next: write the draft from the brief.", agent: { key: "creator", label: "Write it with the Creator" }, edit: "Write it yourself" };
  if (i.status === "DRAFT_REVIEW" && l?.review?.verdict === "CHANGES_REQUESTED")
    return { text: `The approver asked for changes${l.review.note ? `: \u201c${l.review.note}\u201d` : "."}`, agent: { key: "creator", label: "Rewrite with the Creator" }, edit: "Edit it yourself" };
  // Blockers only a person can fix (the post's products, its pin's link): the Creator's runs leave those alone.
  if (i.status === "DRAFT_REVIEW" && l?.check?.overall === "BLOCKER" && personOnly(l.check.results))
    return { text: "The quality check found problems only a person can fix (listed below): the post's products or its pin's link.", edit: "Fix it yourself" };
  if (i.status === "DRAFT_REVIEW" && l?.check?.overall === "BLOCKER")
    return { text: "The quality check found problems to fix (listed below).", agent: { key: "creator", label: "Fix with the Creator" }, edit: "Fix it yourself" };
  if (i.status === "DRAFT_REVIEW" && l && !l.check) return { text: `Next: the quality check reviews v${l.version} before it goes to the approver.`, agent: { key: "quality", label: "Run the quality check" } };
  if (i.status === "REJECTED") return { text: "The approver rejected this post. Edit the draft to send it back through review.", edit: "Edit the draft" };
  if (i.status === "BLOCKED") return { text: "This post is blocked. Edit the draft to send it back through review.", edit: "Edit the draft" };
  return null;
}

export function NextStep({ base, item, noVideo, perms, onEdit, editPaused = false, decides = false }: { /** A decision on this blocked draft waits for this person in the approval section. */ decides?: boolean; base: string; item: ContentItem; /** The post view says the draft has no video. */ noVideo: boolean; perms: string[]; onEdit: () => void; /** Another editor (the draft editor or the alt text) is open: no Edit until it closes. */ editPaused?: boolean }) {
  const step = nextStep(item, noVideo);
  // The agent we started, until the post moves on (status, version or check changes).
  const at = `${item.status}:${item.latest?.version ?? 0}:${item.latest?.check ? 1 : 0}`;
  const [started, setStarted] = useState<{ key: string; runId: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The run finished and the post may look the same: say so, until the post changes or another run starts.
  const [ranOut, setRanOut] = useState(false);
  const workspaceId = workspaceIdOf(base);
  // Before the early return below; the key is unused when the step has no agent.
  const price = useRunPrice(workspaceId, step?.agent?.key ?? "");
  useEffect(() => {
    setStarted(null);
    setError(null);
    setRanOut(false);
  }, [at]);
  const stopped = useCallback((why: string) => {
    setStarted(null);
    setError(why);
  }, []);
  // Finished: drop the spinner even if the post looks the same (the next poll brings any change).
  const finished = useCallback(() => {
    setStarted(null);
    setRanOut(true);
  }, []);
  // Reopened while the agent still works, or started elsewhere: shown from the agents list, not from this panel's memory.
  const atWork = useAgentsAtWork(base, perms);
  if (!step) return null;
  const working = started || (!!step.agent && atWork.includes(step.agent.key));
  const canRun = perms.includes("agents.run");
  const story = isStoryChannel(item.channel);
  const canEdit = perms.includes("content.create") && !story;
  const cant = !(step.agent && canRun) && !((step.edit || step.video) && canEdit) && !(story && step.edit);
  // An approver who can't fix the draft: what they can do is decide on it.
  const decide = cant && decides && !working;

  async function run(key: string) {
    setPending(true);
    setError(null);
    setRanOut(false);
    try {
      await ensureWorkLanguage(base);
      const { run } = await request<{ run: { id: string } }>(`${base}/agents/${encodeURIComponent(key)}/runs`, { method: "POST", body: "{}" });
      setStarted({ key, runId: run.id });
      if (workspaceId) void loadPlanCredits(workspaceId, true);
    } catch (e) {
      if (!isRunCancelled(e)) setError(errorMessage(e, "Couldn't start the agent. Try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-label="Next step" className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4">
      <p className="text-sm">{decide ? `The quality check found problems (listed below). ${decideText(perms.includes("rules.approve"))}` : step.text}</p>
      {working ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          {started ? "Working on it." : `The ${AGENT_NAME[step.agent?.key ?? ""] ?? "agent"} is working through the posts waiting for it.`} This post updates by itself.
          {started && <RunWatch base={base} runId={started.runId} onFailed={stopped} onDone={finished} />}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {step.agent && canRun && (
            <Button size="sm" onClick={() => run(step.agent!.key)} disabled={pending}>
              <Sparkles aria-hidden /> {pending ? "Starting…" : withPrice(step.agent.label, price)}
            </Button>
          )}
          {step.video && canEdit && (
            <Button size="sm" onClick={() => goToSection("release-h")}>
              <Upload aria-hidden /> Add your video
            </Button>
          )}
          {step.edit && canEdit && !editPaused && (
            <Button size="sm" variant={step.video || (step.agent && canRun) ? "outline" : "default"} onClick={onEdit}>
              <Pencil aria-hidden /> {step.edit}
            </Button>
          )}
          {story && step.edit && <p className="text-sm text-muted-foreground">{item.channel === "FACEBOOK_STORY" ? step.edit : "Edit it on the phone."}</p>}
          {decide && <GoToApproval />}
          {cant && !decide && (
            <p className="text-sm text-muted-foreground">Your role can&rsquo;t do this step. Someone who runs agents or edits content will pick it up.</p>
          )}
        </div>
      )}
      {ranOut && <p role="status" className="text-sm text-muted-foreground">The agent finished.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

/** Polls the agents list while a run we started is going; reports it if that run ends FAILED. */
// ponytail: reads each agent's latest run only; if another run of the same agent starts, ours drops out and the spinner waits for the post to change.
function RunWatch({ base, runId, onFailed, onDone }: { base: string; runId: string; onFailed: (why: string) => void; onDone?: () => void }) {
  type Run = { id: string; status: string; error: string | null };
  const pick = useCallback((d: { agents: { lastRun: Run | null }[] }) => d.agents.find((a) => a.lastRun?.id === runId)?.lastRun ?? null, [runId]);
  const run = useBrandData(base, "agents", pick as (d: never) => Run | null).data;
  useEffect(() => {
    if (run?.status === "FAILED") onFailed(run.error || "The agent stopped before finishing. Try again.");
    if (run?.status === "SUCCEEDED") onDone?.();
  }, [run, onFailed, onDone]);
  return null;
}

type StoryView = { rendering: boolean; renderError: string | null; frames: StoryFrameView[] };

const pickStoryView = (d: Partial<StoryView>): StoryView => ({ rendering: d.rendering ?? false, renderError: d.renderError ?? null, frames: d.frames ?? [] });
const storyDone = (v: StoryView) => !v.rendering;

/** A story's rendered frames, read-only: 9:16 thumbnails (click for full size), clips play in place. */
function StoryFrames({ base, item }: { base: string; item: ContentItem }) {
  // Fetched when the version changes and polled only while rendering: each response signs new links, so polling always would reload every picture.
  const url = `${base}/content/${encodeURIComponent(item.id)}`;
  const version = item.latest?.version;
  const { data, failed, reload } = useJob(url, { pick: pickStoryView, done: storyDone, intervals: JOB_INTERVALS.storyRender });
  // The hook's own mount poll is the first fetch; only a real change of version needs a fresh one (fresh never joins an in-flight request).
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void reload();
  }, [reload, version]);
  const [zoom, setZoom] = useState<StoryFrameView | null>(null);
  useEffect(() => {
    if (!zoom) return;
    // Capture phase, and used up: Esc closes the zoom first, not the side peek around it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setZoom(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [zoom]);
  const body = item.latest?.body as unknown as { frames?: { label?: string; headline?: string; body?: string }[]; cta?: string; link?: string } | undefined;
  const facebook = item.channel === "FACEBOOK_STORY";
  // A Facebook story carries its Instagram story's link, but goes out without it.
  const link = body?.link && !facebook ? safeHttpUrl(body.link) : null;
  // Only while its words can still be sent back and the copy deleted.
  const how = !facebook ? "Edit on the phone. " : item.status === "DRAFT_REVIEW" || item.status === "AWAITING_APPROVAL" ? `${storyEditText(item.channel, changesAsked(item))} ` : "";
  return (
    <DraftCard
      label="Story frames"
      kind={channelText(item)}
      title={
        <h2 id="story-h" data-review tabIndex={-1} className="scroll-mt-12 text-feature focus-visible:outline-none">
          Story {item.latest ? `v${item.latest.version}` : ""}
          {item.latest?.byPerson && <span className="ml-2 text-body text-muted-foreground">edited by a person</span>}
        </h2>
      }
    >
      {!data ? (
        failed ? <LoadFailed what="the frames" onRetry={reload} /> : <FramesLoading />
      ) : (
        <>
          {data.rendering && (
            <p role="status" className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> Rendering the frames…
            </p>
          )}
          {data.renderError && <p role="alert" className="mb-3 text-sm text-destructive">{data.renderError}</p>}
          {data.frames.length === 0 && !data.rendering && <p className="text-sm text-muted-foreground">No frames yet.</p>}
          <StoryFrameStrip frames={data.frames} onZoom={setZoom} />
        </>
      )}
      {body?.cta && <p className="mt-3 text-sm"><span className="text-muted-foreground">Button: </span>{body.cta}</p>}
      {link && (
        <p className="mt-1 text-sm">
          <span className="text-muted-foreground">Link: </span>
          <a href={link.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
            {link.hostname} <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{how}The frames here are what you approve.</p>
      {/* Radix portals this to the body: the peek is a containing block for fixed children (its translate). */}
      <Dialog open={!!zoom?.url} onOpenChange={(o) => !o && setZoom(null)}>
        <DialogContent aria-describedby={undefined} className="w-auto max-w-[calc(100%-2rem)] p-3 sm:p-3">
          <DialogTitle className="sr-only">Frame {zoom?.n}</DialogTitle>
          {zoom?.url && (
            // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
            <img src={zoom.url} alt={`Frame ${zoom.n} full size`} className="max-h-[85vh] w-auto rounded-lg" />
          )}
        </DialogContent>
      </Dialog>
    </DraftCard>
  );
}

/**
 * The draft's pictures with their signed previews, for publishing. Only when every key has its link (GET content signs
 * only this brand's keys, so a stored foreign key would shift the pairs); otherwise none, and the person adds images.
 */
export function draftPhotos(item: Pick<ContentItem, "latest">): { key: string; previewUrl: string }[] {
  const keys = item.latest?.body.photoKeys ?? [];
  const urls = item.latest?.photoUrls ?? [];
  return keys.length && keys.length === urls.length ? keys.map((key, n) => ({ key, previewUrl: urls[n]! })) : [];
}

/**
 * "Preview" with an eye and a new-tab mark: the Post Preview in a new browser tab (the drawer or calendar stays as it
 * was). The platform's name is in the accessible name only. Inline, so it sits on the text baseline beside Show on
 * calendar; on a touch screen an invisible padded area makes it at least 44 px tall without moving the line.
 */
function PreviewLink({ id, channel, title, className }: { id: string; channel: string; title?: string; className?: string }) {
  const provider = CHANNEL_PROVIDER[channel];
  const platform = (provider && PROVIDER_NAME[provider]) ?? CHANNEL_LABEL[channel] ?? "its channel";
  return (
    <a
      href={postPreviewHref(id)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Preview${title ? ` ${title}` : ""} on ${platform} (opens in a new tab)`}
      className={cn("relative w-fit whitespace-nowrap rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:before:absolute pointer-coarse:before:-inset-x-2 pointer-coarse:before:-inset-y-3 pointer-coarse:before:content-['']", className)}
    >
      <Eye aria-hidden className="mr-1 inline size-[1em] align-[-0.125em]" />
      Preview
      <ExternalLink aria-hidden className="ml-1 inline size-[0.85em] align-[-0.05em]" />
    </a>
  );
}

/**
 * A post's "Show on calendar": the calendar in Month view on the post's month with this post open (?post=&at=), keeping
 * the calendar's filters when it's already the page. `at` goes as the post's instant: the calendar takes its month in
 * the brand's zone, as it draws its days.
 */
function ShowOnCalendar({ id, at }: { id: string; at: string }) {
  const router = useRouter();
  const go = () => {
    const here = window.location.pathname === "/calendar";
    const q = new URLSearchParams(here ? withTrack(window.location.search, null) : ""); // out of Track, to its day in Month
    for (const k of ["agent", "peek", "panel", "day", "show"]) q.delete(k);
    q.set("post", id);
    q.set("at", at);
    navigate(router, `/calendar?${q.toString()}`, window.location.pathname);
    if (here) window.dispatchEvent(new CustomEvent(SHOW_ON_CALENDAR, { detail: at }));
  };
  return (
    <Button type="button" variant="outline" size="sm" onClick={go} className="gap-1.5">
      <CalendarDays aria-hidden />
      Show on calendar
    </Button>
  );
}

/**
 * The posts at an agent's stage, each opening in place, with its idea's name and its date (changeable in place). The
 * agent's own input comes first, exactly what its card counts; then what it finished and the next step hasn't taken
 * (older ones too), without `exclude`, the latest run's posts listed apart. Brand-wide queue. `part`: only the input
 * ("waits", which also says loading, failed and nothing waiting) or only the rest; none: both, or nothing at all.
 */
export function StageQueue({ base, agentKey, exclude, onOpenPost, perms = NO_PERMS, part, title = "Still waiting at this stage" }: { base: string; agentKey: string; exclude: readonly string[]; onOpenPost: (id: string) => void; /** Whether the person may change a date (none: dates are plain text). */ perms?: readonly string[]; part?: "waits" | "next"; /** The section heading (the agent drawer names its scope). */ title?: string }) {
  const pick = useCallback((d: { items: ContentItem[] }) => d.items, []);
  const { data, failed, reload } = useBrandData(base, "content", pick as (d: never) => ContentItem[]);
  const zone = useBrandZone(base).zone;
  const headId = useId();
  const groups = data && zone
    ? stageQueue(agentKey, data)
        .filter((g) => !part || g.waits === (part === "waits"))
        .map((g) => (g.waits ? g : { ...g, posts: g.posts.filter((p) => !exclude.includes(p.id)) }))
        .filter((g) => g.posts.length)
    : null;
  if (!groups?.length && part !== "waits") return null;
  // In the drawer (`part`) it sits among the DrawerSections, so it takes their heading.
  const Head = part ? "h3" : "h2";
  return (
    <section aria-labelledby={headId} className="flex flex-col gap-3">
      <Head id={headId} className={part ? "text-sm font-semibold" : "text-base font-semibold"}>{title}</Head>
      {!groups && (failed && !data ? <LoadFailed what="the waiting posts" onRetry={() => void reload()} /> : <ListSkeleton label="Loading the waiting posts" rows={2} />)}
      {groups?.length === 0 && <p className="text-sm text-muted-foreground">Nothing is waiting for it.</p>}
      {groups?.map((g) => (
        <div key={g.key} className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">{g.label} · {g.posts.length}</p>
          <ul className="divide-y divide-border rounded-card border border-card-line bg-card">
            {g.posts.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="break-words">{p.title}</span>
                  <FromIdea item={p} />
                  <span className="text-xs text-muted-foreground">
                    {CHANNEL_LABEL[p.channel] ?? p.channel} · <ChangeDateButton base={base} item={p} perms={perms} text={p.scheduledFor ? shortDay(p.scheduledFor, zone!) : "No date"} />
                  </span>
                </div>
                <button type="button" aria-label={`Open post: ${p.title}`} onClick={() => onOpenPost(p.id)} className="min-h-6 shrink-0 rounded-sm text-xs font-medium text-primary-strong underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
                  Open post
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
const NO_PERMS: readonly string[] = [];

export function ContentView({ base, perms, id, reelsOn, brandId, onLoaded, previewOn = false }: { base: string; perms: string[]; id: string; reelsOn: boolean; brandId: string; /** Flag `posteditor`: the Post Preview page is on, so the drawer's header links to it beside Show on calendar. */ previewOn?: boolean; /** Told the post once it is found (listed or read by id): a studio reel opened by link gets its Open full page. */ onLoaded?: (item: ContentItem) => void }) {
  const pick = useCallback((d: { items: ContentItem[] }) => d.items, []);
  const { data, failed, reload } = useBrandData(base, "content", pick as (d: never) => ContentItem[]);
  // The header's day in the brand's zone, as the calendar and the Date and time row show it.
  const zone = useBrandZone(base).zone;
  // A post outside the calendar window (an old one, opened from a link) isn't in the list: ask for it by id, once per id.
  // lookup: loading until answered; "done" with no post is a 404, "failed" shows a retry.
  const [outside, setOutside] = useState<ContentItem | null>(null);
  const [lookup, setLookup] = useState<"loading" | "done" | "failed">("loading");
  const [tries, setTries] = useState(0);
  const listed = data?.find((i) => i.id === id);
  const missing = !!data && !listed;
  useEffect(() => {
    if (!missing) return;
    let live = true;
    setLookup("loading");
    request<{ items: ContentItem[] }>(`${base}/content?id=${encodeURIComponent(id)}`).then(
      (r) => live && (setOutside(r.items[0] ?? null), setLookup("done")),
      (e) => live && (e instanceof ApiError && e.status === 404 ? (setOutside(null), setLookup("done")) : setLookup("failed")),
    );
    return () => {
      live = false;
    };
  }, [missing, base, id, tries]);
  const item = listed ?? (outside?.id === id ? outside : undefined);
  const found = !!item;
  const reveal = useReveal(!found);
  // Deleted from here: said so at once, while the lists are read again.
  const [deleted, setDeleted] = useState<string | null>(null);
  useEffect(() => {
    if (item) onLoaded?.(item);
    // Once per post found, not on every poll of the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, onLoaded]);
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [id]);
  // The Preview's alt text field is open: Approve is hidden until it is saved or cancelled, as while editing the draft.
  const [altEditing, setAltEditing] = useState(false);
  // One editor at a time: while the draft editor or the alt text is open, the other Edit buttons wait.
  const editPaused = editing || altEditing;
  // This person's last save in Preview: the post and the version it was made against (ReleasePanel ownSaveFrom). Kept
  // with the post's id, since the Overview's side peek reuses this view for another post without remounting it.
  const [ownSave, setOwnSave] = useState<{ id: string; from: number } | null>(null);
  // Every picture of the draft under review rendered in Preview: Approve waits for it (an approver signs off what they saw).
  const [mediaReady, setMediaReady] = useState(true);
  // The timeline loads on its own (PostTimeline) and shows nothing when it can't: the strip lists it once it shows.
  const [timelineShown, setTimelineShown] = useState(false);
  // The server's allow list (EDITABLE), as the full page's editorRefusal: a cancelled post isn't offered Edit.
  const canEdit = perms.includes("content.create") && !!item && EDITABLE.includes(item.status) && !item.studio;
  // Who can own a post, read once when the person may reassign (a plain fetch: the 6 s poll must not carry it).
  const canAssign = perms.includes("content.create");
  const [owners, setOwners] = useState<{ id: string; name: string | null }[]>([]);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [ownersFailed, setOwnersFailed] = useState(false);
  useEffect(() => {
    if (!canAssign) return;
    setOwnersFailed(false);
    request<{ owners: { id: string; name: string | null }[] }>(`${base}/content/owners`).then((r) => setOwners(r.owners), () => setOwnersFailed(true));
  }, [canAssign, base]);
  const [assigning, setAssigning] = useState(false);
  useEffect(() => setOwnerError(null), [id]);
  const assign = (userId: string | null) => {
    setOwnerError(null);
    setAssigning(true);
    // Refresh the source the post came from: the list, or the by-id lookup for a post outside the window.
    const refresh = () => (listed ? reload() : request<{ items: ContentItem[] }>(`${base}/content?id=${encodeURIComponent(id)}`).then((r) => setOutside(r.items[0] ?? null)));
    request(`${base}/content/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ action: "setOwner", userId }) })
      .then(refresh)
      .catch((e) => setOwnerError(errorMessage(e)))
      .finally(() => setAssigning(false));
  };
  const brief = (item?.brief ?? {}) as Brief;
  // The post view the release panel polls (it stays the one poller, mounted while editing too): the header reads it.
  const { data: release, reload: reloadRelease } = useJob(`${base}/content/${encodeURIComponent(id)}`, { pick: asRelease, intervals: JOB_INTERVALS.publishing, off: true });
  const decides = item?.status === "DRAFT_REVIEW" && decisionWaits(item.status, release ?? undefined, perms.includes("content.approve"));
  const readyPill = item ? readinessPill(item.status, release?.readiness, release?.copyFor) : null;
  const messages = usePostMessages(base, id, item ? `${item.status}:${item.latest?.version ?? 0}` : "");
  const sections: ReviewSection[] = item
    ? [
        ...(messages.data?.messages.length ? [{ id: "messages-h", label: "Messages" }] : []),
        ...(previewKind(item) !== "none" ? [{ id: "preview-h", label: "Preview" }] : []),
        { id: isStoryChannel(item.channel) ? "story-h" : "draft-h", label: "Content" },
        { id: "brief-h", label: "Brief" },
        ...(item.latest?.check || item.latest?.checkOptional || release ? [{ id: "checks-h", label: "Checks" }] : []),
        { id: "release-h", label: "Publish" },
        ...(release && (release.decisions.length || (release.mainVersions && (release.latestVersion ?? 0) > 1) || release.attempts.length || release.photoRemovals?.length || release.typeChanges?.length) ? [{ id: "history-h", label: "History" }] : []),
        ...(timelineShown ? [{ id: "timeline-h", label: "Timeline" }] : []),
      ]
    : [];
  // An Instagram Reel meant for Facebook too: where they are on, whoever can edit makes its Facebook one here.
  const [madeReel, setMadeReel] = useState<string | null>(null);
  const forFacebook = !!item && forFacebookToo(item);
  const facebookReel = !release?.facebookReels || item?.channel !== "INSTAGRAM_REEL" || item.studio || (!forFacebook && madeReel !== id) ? undefined
    : perms.includes("content.create") ? <div className="mt-3"><MakeFacebookReel key={id} url={`${base}/content/${encodeURIComponent(id)}`} item={item} waits={editPaused} marked={forFacebook} lead={FACEBOOK_REEL_TO_MAKE} onMade={() => { setMadeReel(id); void reload(); }} /></div>
    : <p className="mt-2 text-sm">{FACEBOOK_REEL_TO_MAKE}</p>;
  usePeekTitle(item?.title);
  // Another post of the group opens in this same panel, with the page's other parameters kept.
  const pathname = usePathname();
  const search = useSearchParams();

  return (
    <div>
      {deleted === id ? (
        <p role="status" className="p-6 text-sm text-muted-foreground">This post is deleted.</p>
      ) : !item ? (
        data ? (
          lookup === "done" ? (
            <p className="p-6 text-sm text-muted-foreground">This post no longer exists.</p>
          ) : lookup === "failed" ? (
            <LoadFailed what="this post" onRetry={() => setTries((n) => n + 1)} className="p-6" />
          ) : (
            <PostDrawerSkeleton key="loading" />
          )
        ) : failed ? (
          <LoadFailed what="this post" onRetry={reload} className="p-6" />
        ) : (
          <PostDrawerSkeleton key="loading" />
        )
      ) : (
        // relative: hidden file inputs (absolute) stay in the scrolling body, or they overflow the shell and it scrolls the drawer.
        <div className={cn("post-review relative flex flex-col gap-5 px-5 py-5", reveal)}>
          <AgentHeader agent="wave" fromContext={!!item.latest && !item.latest.byPerson && !item.studio} />
          <ReviewHeader
            item={item}
            when={item.scheduledFor ? (zone ? shortDay(item.scheduledFor, zone) : null) : "no date"}
            statusLabel={statusText(item)}
            release={release ?? undefined}
            sections={sections}
            extra={readyPill && <StatusBadge tone={readyPill.tone} className="px-2">{readyPill.text}</StatusBadge>}
            dateAction={
              <div className="flex flex-wrap items-center gap-2">
                {item.scheduledFor ? <ShowOnCalendar id={item.id} at={item.scheduledFor} /> : <AddDateButton base={base} id={item.id} title={item.title} status={item.status} perms={perms} onChanged={reload} className="h-8 px-3" />}
                {previewOn && item.latest && (
                  // The full Post Preview (its own page): the post as its platform shows it, at every status.
                  <PreviewLink id={item.id} channel={item.channel} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5 [&_svg]:mx-0")} />
                )}
                {deletable(item, perms) && <DeletePostButton base={base} item={item} onDeleted={() => setDeleted(id)} />}
              </div>
            }
          />
          <PostStepLine post={item} note={stepNote(item, item.writing)} />
          <AlsoOn posts={alsoOnPosts(data ?? [], item, release?.alsoOn)} zone={zone} href={(to) => postHref(pathname, search.toString(), to)} />
          <PostMessages key={`messages-${id}`} thread={messages} base={base} />
          {item.channel === "INSTAGRAM_STORY" && item.latest && release?.facebookStories && perms.includes("content.create") && (
            <MakeFacebookStory key={id} url={`${base}/content/${encodeURIComponent(id)}`} item={item} alsoOn={release.alsoOn} onChanged={() => { void reload(); void reloadRelease(); }} />
          )}
          <PostDateRow base={base} id={item.id} status={item.status} scheduledFor={item.scheduledFor} perms={perms} onChanged={reload} />
          <div>
            {item.opportunity && <p className="text-sm text-muted-foreground">From the idea: {item.opportunity.title}{item.opportunityId && <TrackIdeaLink id={item.opportunityId} title={item.opportunity.title} className="ml-2" />}</p>}
            {canAssign ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span aria-hidden className="text-muted-foreground">Owner</span>
                {/* The styled dropdown the calendar filters use: its accessible name says "Owner: <who>". */}
                <FilterSelect
                  label="Owner"
                  disabled={assigning}
                  value={item.owner?.id ?? ""}
                  onChange={(v) => assign(v || null)}
                  options={[
                    { value: "", label: "Unassigned" },
                    ...(item.owner && !owners.some((o) => o.id === item.owner!.id) ? [{ value: item.owner.id, label: item.owner.name ?? "Unnamed" }] : []),
                    ...owners.map((o) => ({ value: o.id, label: o.name ?? "Unnamed" })),
                  ]}
                />
                {ownerError && <span role="alert" className="text-xs text-destructive">{ownerError}</span>}
                {ownersFailed && <span className="text-xs text-muted-foreground">Couldn&rsquo;t load owners.</span>}
              </div>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Owner: {ownerLabel(item.owner)}</p>
            )}
            {item.wontGoOut && (
              <p role="status" className={cn("mt-2 flex items-start gap-2 rounded-lg px-3 py-2 text-sm", TONE_CLASS.warn)}>
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                {item.wontGoOut}
              </p>
            )}
            {item.publishIssue && (
              <p role="status" className={cn("mt-2 flex items-start gap-2 rounded-lg px-3 py-2 text-sm", TONE_CLASS[toneOf(item.publishIssue)])}>
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  <span className="font-medium">{item.publishIssue === "FAILED" ? "Not posted." : "Check needed: it may or may not have posted."}</span>{" "}
                  {/* Worded as the server words it (publicRefusal), also when an older server sends the raw text. */}
                  {publicRefusal(CHANNEL_PROVIDER[item.channel] ?? "", item.publishError, null).error}
                </span>
              </p>
            )}
          </div>

          {item.studio ? (
            <section aria-label="Made in Reels" className="flex flex-col items-start gap-3 border-t border-border pt-5">
              <p className="text-sm">Made in Reels. Change its plan, video and caption there.</p>
              {reelsOn ? (
                <Button size="sm" asChild>
                  <Link href={reelHref(item.id, brandId)}>Open in Reels</Link>
                </Button>
              ) : null}
            </section>
          ) : editing ? null : !isHandReel(item) && item.needsAttention && item.status === "DRAFT_REVIEW" && item.latest?.check ? (
            <NeedsAttention
              base={base}
              itemId={item.id}
              version={item.latest.version}
              results={item.latest.check.results}
              canRewrite={perms.includes("content.create")}
              canEdit={perms.includes("content.create") && !isStoryChannel(item.channel)}
              editPaused={editPaused}
              decide={decides ? decideText(perms.includes("rules.approve")) : null}
              onEdit={() => setEditing(true)}
              onChanged={reload}
            />
          ) : (
            <NextStep base={base} item={item} noVideo={release?.hasVideo === false} perms={perms} onEdit={() => setEditing(true)} editPaused={editPaused} decides={decides} />
          )}

          {/* The review in order: what goes out (preview, then its text), the brief, the checks, then approval and publishing. */}
          <PreviewSection base={base} item={item} release={release ?? undefined} perms={perms} editing={editing} onChanged={reload} onMediaReady={setMediaReady} onAltEditing={setAltEditing} onOwnSave={(from) => setOwnSave({ id: item.id, from })} />

          {isStoryChannel(item.channel) ? (
            <StoryFrames base={base} item={item} />
          ) : (
            <DraftSection
              base={base}
              item={item}
              editing={editing}
              canEdit={canEdit && !altEditing}
              onEdit={() => setEditing(true)}
              onCancel={() => setEditing(false)}
              onSaved={() => {
                // The person's own save: Approve moves its pin to the version it made (ownSaveOnPin) rather than
                // announce "vN+1 arrived" when a poll skips DRAFT_REVIEW.
                if (item.latest) setOwnSave({ id: item.id, from: item.latest.version });
                setEditing(false);
                void reload();
              }}
              posted={release?.latestVersion === item.latest?.version ? release?.posted : undefined}
              byHand={release?.requirements && !release.requirements.provider}
              premium={release?.x?.premium}
            />
          )}

          <BriefSection brief={brief} products={release?.products} issues={release?.productIssues} facebookReel={facebookReel} />

          <ChecksSection base={base} item={item} release={release ?? undefined} canEdit={canEdit && !editPaused} canApprove={perms.includes("content.approve") && !editPaused} canConnect={perms.includes("integrations.manage")} onEdit={() => setEditing(true)} onChanged={reload} />


          <ReleasePanel className="rounded-none border-0 border-t p-0 pt-5" base={base} id={item.id} channel={item.channel} status={item.status} version={item.latest?.version ?? null} packageHash={item.latest?.packageHash} editing={editing} altEditing={altEditing} ownSaveFrom={ownSave?.id === item.id ? ownSave.from : null} qualityBlocked={item.latest?.check?.overall === "BLOCKER" && !item.latest.checkOptional} perms={perms} onChanged={reload} pinLink={item.channel === "PINTEREST_PIN" ? item.latest?.body.pinLink : null} photos={draftPhotos(item)} draftBody={item.latest?.body} previewOwnsMedia={previewKind(item) !== "none"} mediaReady={mediaReady} />

          {/* Last, after the approvals and posting tries: the post's steps from idea to published and the agents' runs. */}
          <PostTimeline base={base} itemId={item.id} refreshKey={`${item.status}:${item.latest?.version ?? 0}:${item.latest?.check?.overall ?? ""}`} onShown={setTimelineShown} needsPerson={item.status === "BLOCKED" || (item.status === "DRAFT_REVIEW" && !!item.needsAttention)} />
          <PeekSlot to="footerEnd">
            <TellTeam key={id} thread={messages} />
          </PeekSlot>
        </div>
      )}
    </div>
  );
}

/**
 * Keeps an element as tall as the page leaves it with the workflow card after it (its next sibling) closed, so opening
 * that card pushes the page down instead of squeezing the month. Measured in one go (card body hidden, height read, both
 * put back, nothing painted in between) when the month changes, the window is resized, or the card's header comes in or
 * changes height (its "Next" line arrives with the counts), and not while the card opens or closes.
 * Ceiling: a page that gets shorter another way (the unsaved bar) is measured again only on the next of those.
 */
function useHeightWithCardClosed({ y, m }: { y: number; m: number }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const card = el?.nextElementSibling;
    if (!el || !card) return;
    const main = el.closest("main");
    const header = () => card.querySelector<HTMLElement>("button[aria-expanded]");
    let seen = header()?.offsetHeight ?? 0;
    const measure = () => {
      const body = header()?.nextElementSibling as HTMLElement | null | undefined;
      const scrolled = main?.scrollTop ?? 0;
      el.style.minHeight = "";
      if (body) body.style.display = "none";
      const h = el.offsetHeight;
      if (body) body.style.display = "";
      el.style.minHeight = `${h}px`;
      if (main) main.scrollTop = scrolled;
    };
    measure();
    const ro = new ResizeObserver(() => {
      const h = header()?.offsetHeight ?? 0;
      if (h === seen) return;
      seen = h;
      measure();
    });
    ro.observe(card);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      el.style.minHeight = "";
    };
  }, [el, y, m]);
  return setEl;
}

/**
 * The calendar's channel pills (owner 2026-12-14): one per network, no Meta group and no Instagram formats apart.
 * "Instagram" and "Facebook" are their groups (every format). A filter already set to something else (an older link,
 * the chat's channel context) is added at the end so the chosen pill still shows.
 */
const PILL_CHANNELS = ["instagram", "facebook", "PINTEREST_PIN", "THREADS_POST", "LINKEDIN_POST", "X_POST", "YOUTUBE_VIDEO"] as const;
const PILL_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook" };
function pillChannels(current?: string): string[] {
  const list: string[] = [...PILL_CHANNELS];
  return current && !list.includes(current) ? [...list, current] : list;
}


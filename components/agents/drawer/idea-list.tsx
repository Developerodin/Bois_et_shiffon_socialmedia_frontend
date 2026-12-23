"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, Check, ListFilter, Search, Undo2, X } from "lucide-react";
import type { DrawerOutputsProps } from "@/components/agents/drawer/scout-outputs";
import { parseIdeasView, type IdeasView } from "@/components/agents/drawer/drawer-lists";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { IdeaCard, SnoozeMenu } from "@/components/agents/drawer/idea-card";
import { JumpToTop } from "@/components/agents/drawer/jump-to-top";
import { IdeasFilterBulk } from "@/components/agents/drawer/ideas-filter-bulk";
import { IdeaReview, type ReviewLeft, type ReviewStart } from "@/components/agents/drawer/idea-review";
import {
  backInReviewText, chunkSteps, undoDoneIds, doneText, filterShortText, FRESH_LABEL, ideaPickable, keyDecision, leavesList, listKey, pickCapText, pickUpTo, planGate, plannableNow, postPreview, problemIds, refusalText, restoredNotSnoozed, runUndo, shortlistedText, TAB_LABEL, undoMissText, undoRefusal, undoSteps,
  type ActResult, type IdeaActionBody, type UndoChanged, type UndoStep,
} from "@/components/agents/drawer/idea-actions";
import { usePlanPost } from "@/components/agents/drawer/plan-post-dialog";
import { PlanWithAgents } from "@/components/agents/plan-with-agents";
import { PlatformFilter, PlatformQuickChips } from "@/components/filters/platform-filter";
import { translateIdeas, type TranslatedIdea } from "@/components/languages/languages";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { ListSkeleton } from "@/components/settings/shared";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { useBarHeightVar } from "@/components/shell/use-bar-height-var";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FilterSelect } from "@/components/ui/filter-select";
import { Input } from "@/components/ui/input";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useIdeasFilter, useIdeasPages } from "@/components/workspace/use-ideas-pages";
import { useLoadOnScroll } from "@/components/workspace/use-load-on-scroll";
import { useInstant } from "@/components/workspace/use-instant";
import { JOB_INTERVALS } from "@/components/workspace/use-job";
import type { Opportunity } from "@/components/workspace/content-panels";
import { useOpenAgent } from "@/components/workspace/use-open-agent";
import { AUTO_LOAD_MAX, autoLoadOn, countText, ideasAnnouncement, jumpLabel, narrowCount, type IdeasFilter } from "@/lib/ideas-filter";
import { platformOptions } from "@/lib/platform-filter";
import { cn } from "@/lib/utils";
import { IDEA_ACTION_TARGET, IDEA_BULK_MAX, IDEA_FORMATS, IDEA_REASON_MAX, MAX_WORKFLOW_IDEAS, MAX_WORKFLOW_POSTS, type IdeaActionKey, type IdeaBulkResult, type IdeaFilterResult, type IdeaFormat, type IdeaFreshness, type IdeaSort, type IdeaStatus, type IdeaTab } from "@/shared";

const TABS: readonly { value: IdeaTab; label: string }[] = (["review", "shortlisted", "snoozed", "planned", "history"] as const).map((value) => ({ value, label: TAB_LABEL[value] }));
const EMPTY: Record<IdeaTab, string> = {
  review: "Nothing to review. Run Scout for new ideas.",
  shortlisted: "Nothing shortlisted. Shortlist the ideas you like, then plan them into posts.",
  snoozed: "No snoozed ideas. Snooze an idea to see it again later.",
  planned: "No ideas planned into posts yet.",
  history: "Nothing here yet: dismissed, archived and expired ideas show here.",
};
const FORMAT_LABEL: Record<IdeaFormat, string> = { post: "Post", carousel: "Carousel", reel: "Reel", story: "Story", pin: "Pin", video: "Video" };
/** A drawer poll: Scout runs are watched apart and actions refresh on their own (plan review, performance M6). */
const DRAWER_POLL = JOB_INTERVALS.agentWatch;
/** Cards or Lines, per browser for every brand (owner, Q16). */
const VIEW_KEY = "scout-ideas.view.v1";
const VIEWS: readonly { value: IdeasView; label: string }[] = [
  { value: "cards", label: "Cards" },
  { value: "lines", label: "Lines" },
];
/** Search waits this long after the last key (plan 1c). */
const SEARCH_DEBOUNCE_MS = 300;

type Picked = Map<string, Opportunity>;

/** The title search: typed at once, sent SEARCH_DEBOUNCE_MS after the last key; a change from elsewhere (Clear) shows. */
function SearchField({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const t = setTimeout(() => onChange(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    // At least 11rem beside the toolbar's controls (they wrap past it, never squeeze it); a row of its own when the
    // drawer body is under 28rem (a phone, a 400 px drawer).
    <label className="relative flex min-w-0 flex-1 basis-44 items-center @max-md:basis-full">
      <span className="sr-only">Search ideas by title</span>
      <Search aria-hidden className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
      <Input type="search" value={text} maxLength={200} placeholder="Search ideas" onChange={(e) => setText(e.target.value)} className="h-8 pl-8 text-xs md:text-xs pointer-coarse:h-11" />
    </label>
  );
}

/**
 * Product, formats, freshness, evergreen, Strong product fit and, on History, Window passed, in one menu: "Filters (n)".
 * Products only from the rows' resolved ones (security M-7).
 */
function NarrowMenu({ filter, set, products }: { filter: IdeasFilter; set: (f: IdeasFilter) => void; products: readonly { id: string; title: string }[] }) {
  const n = narrowCount(filter);
  const keep = (e: Event) => e.preventDefault();
  const formats = filter.format ?? [];
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant={n ? "secondary" : "outline"} aria-label={`Filters${n ? `, ${n} on` : ""}`}>
          <ListFilter aria-hidden /> Filters{n ? ` (${n})` : ""}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(70vh,var(--radix-dropdown-menu-content-available-height))] w-64">
        <DropdownMenuLabel>Product</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={filter.product ?? ""} onValueChange={(v) => set({ ...filter, product: v || undefined })}>
          <DropdownMenuRadioItem value="" onSelect={keep}>Any product</DropdownMenuRadioItem>
          {products.map((p) => (
            <DropdownMenuRadioItem key={p.id} value={p.id} onSelect={keep}>
              <span className="truncate">{p.title}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Format</DropdownMenuLabel>
        {IDEA_FORMATS.map((f) => (
          <DropdownMenuCheckboxItem key={f} checked={formats.includes(f)} onSelect={keep} onCheckedChange={(on) => set({ ...filter, format: on ? [...formats, f] : formats.filter((x) => x !== f) })}>
            {FORMAT_LABEL[f]}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Found</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={filter.fresh ?? ""} onValueChange={(v) => set({ ...filter, fresh: (v || undefined) as IdeaFreshness | undefined })}>
          <DropdownMenuRadioItem value="" onSelect={keep}>Any time</DropdownMenuRadioItem>
          {(Object.keys(FRESH_LABEL) as IdeaFreshness[]).map((f) => (
            <DropdownMenuRadioItem key={f} value={f} onSelect={keep}>{FRESH_LABEL[f]}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={filter.timing === "evergreen"} onSelect={keep} onCheckedChange={(on) => set({ ...filter, timing: on ? "evergreen" : undefined })}>
          Evergreen only
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked={filter.signal === "product_fit"} onSelect={keep} onCheckedChange={(on) => set({ ...filter, signal: on ? "product_fit" : undefined })}>
          Strong product fit only
        </DropdownMenuCheckboxItem>
        {filter.status === "history" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Show</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={filter.kind ?? ""} onValueChange={(v) => set({ ...filter, kind: v === "expired" ? "expired" : undefined })}>
              <DropdownMenuRadioItem value="" onSelect={keep}>All</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="expired" onSelect={keep}>Window passed</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Scout's Outputs with the flag `scout-ideas` (plan 2026-12-04-scout-ideas.md, Phase 1): the server's paged list
 * (useIdeasPages) in lifecycle tabs with counts, a sort, search and filters; each card's actions; a bulk bar on POST
 * opportunities/bulk with Undo; the list's keys; Load more, and load on scroll up to AUTO_LOAD_MAX with Jump to top
 * (plan 2026-12-07-scout-ideas-ux.md, Phase 1).
 * Gates (role matrix): reading brand.read; deciding (Shortlist, Snooze, Dismiss, Archive, Restore, alone or in bulk)
 * content.create; Plan agents.run; Translate agents.read.
 * Failure modes: a refused bulk request changes nothing and names the ideas that stopped it; a card's action that fails
 * shows its card again; Undo is one request per earlier status, so a refusal midway leaves the earlier ones undone and
 * says so; a Scout run restarts the pages (scores move).
 */
export function ScoutIdeaList({ base, perms, onOpenPost }: DrawerOutputsProps) {
  const [filter, setFilter] = useIdeasFilter(base, "drawer");
  const tab = filter.status as IdeaTab;
  const canDecide = perms.includes("content.create");
  const canPlan = perms.includes("agents.run");
  const canRead = perms.includes("agents.read");
  const canSelect = canDecide || canPlan;
  const ideas = useIdeasPages<Opportunity>(base, filter, canRead, DRAWER_POLL);
  const { fmt, zones } = useBrandTimes(base);
  // An idea whose action leaves it in this tab (Keep as is, dismissing an archived one): its new status at once.
  const { shown: instant, run: instantly } = useInstant<IdeaStatus>();
  const rows = ideas.items;
  const items = useMemo(() => (rows && instant.size ? rows.map((o) => (instant.has(o.id) ? { ...o, status: instant.get(o.id)!.value } : o)) : rows), [rows, instant]);
  // Read through a ref, so the callbacks the memoised cards get stay the same across polls and renders.
  const itemsNow = useRef(items);
  itemsNow.current = items;
  const { hide, unhide, refresh, settled } = ideas;

  const [picked, setPicked] = useState<Picked>(new Map());
  const pickedNow = useRef(picked);
  pickedNow.current = picked;
  // Said when a selection is full (IDEA_BULK_MAX: what one bulk request changes).
  const [capNote, setCapNote] = useState<string | null>(null);
  // Each card's action in flight: a card is free again when its PATCH answers, so quick triage (S, S, D) never waits on a read.
  const [acting, setActing] = useState<ReadonlyMap<string, IdeaActionKey>>(new Map());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<IdeaActionBody | null>(null);
  const [reasoning, setReasoning] = useState(false);
  const [reason, setReason] = useState("");
  const [translations, setTranslations] = useState<Map<string, TranslatedIdea>>(new Map());
  const [shownTranslated, setShownTranslated] = useState<Set<string>>(new Set());
  const [translating, setTranslating] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  // The card whose Snooze menu the Z key opened: its pick counts as acting from the card (focus moves to the next one).
  const [keySnooze, setKeySnooze] = useState<string | null>(null);
  const keySnoozeNow = useRef<string | null>(null);
  const closeKeySnooze = useCallback(() => {
    // Radix runs an item's onSelect before it closes, so a pick has read this already; Escape just forgets it.
    keySnoozeNow.current = null;
    setKeySnooze(null);
  }, []);
  const listRef = useRef<HTMLUListElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  // Cards or Lines, remembered per browser. Until it is read the cards wait (`viewRead`), so a reopened drawer with page 1
  // cached never shows a frame of Cards first.
  const { value: view, pick: pickView, loaded: viewRead } = useStoredChoice<IdeasView>(VIEW_KEY, parseIdeasView, "cards");

  // Overlooked off To review falls back to the default sort in cleanIdeasFilter (writeIdeasFilter), the one copy of that rule.
  const set = setFilter;
  const setTab = (t: IdeaTab) => {
    setPicked(new Map());
    setCapNote(null);
    setConfirm(null);
    setReasoning(false);
    set({ ...filter, status: t });
  };
  const setQ = useCallback((q: string) => set({ ...filter, q: q || undefined }), [filter, set]);
  // A server that refuses Best first (older than this web; EC2 deploys first, owner Q18): Scout's ranking instead, once
  // (sortRefused is false on best), kept for the tab's session like any sort.
  const refused = ideas.sortRefused;
  useEffect(() => {
    if (refused) set({ ...filter, sort: "best" });
  }, [refused, filter, set]);

  // Product options: every product a loaded row resolved (this brand's, not archived), kept while the drawer is open.
  const seenProducts = useRef(new Map<string, string>());
  for (const o of items ?? []) for (const p of o.products ?? []) seenProducts.current.set(p.id, p.title);
  const products = [...seenProducts.current].map(([id, title]) => ({ id, title }));

  const titleOf = useCallback((id: string) => picked.get(id)?.title ?? items?.find((o) => o.id === id)?.title, [picked, items]);

  /**
   * Undo a done action: each idea back to its previous status, from the snapshot taken before it. Resolves true when
   * every idea went back (review mode then shows the idea again), false when any was left as it was or Undo stopped.
   */
  const undo = useCallback(async (did: IdeaActionKey, changed: readonly UndoChanged[], before: ReadonlyMap<string, Opportunity>, resume?: { steps: UndoStep[]; done: string[] }): Promise<boolean> => {
    // In requests of at most IDEA_BULK_MAX ideas (a bulk-filter group is up to 500). `resume`: the steps left after a
    // stop, and the ideas already all the way back, so the count goes on across Try again.
    const planned = resume ? { steps: resume.steps, skipped: [] } : undoSteps(did, changed, before, zones.brand, new Date());
    const steps = resume?.steps ?? chunkSteps(planned.steps, IDEA_BULK_MAX);
    const sentAt = new Set<number>();
    const { skipped } = planned;
    let at = 0;
    // The steps the server took, for what a restore-then-snooze left half done.
    const sent: UndoStep[] = [];
    const titleBefore = (id: string) => before.get(id)?.title;
    try {
      // Each step expects the status its ideas have now: one someone changed meanwhile is named and left as it is.
      const miss = await runUndo(
        steps,
        async (s) => {
          at = steps.findIndex((x, i) => i >= at && x.ids.some((id) => s.ids.includes(id)));
          await request(`${base}/opportunities/bulk`, { method: "POST", body: JSON.stringify({ ids: s.ids, ...s.body, expect: s.expect }) });
          sent.push(s);
          sentAt.add(at);
        },
        (e) => (e instanceof ApiError ? undoRefusal(e.status, e.data) : null),
      );
      if (miss.changed.length || miss.blocked.length) toast({ tone: "warning", title: "Undo left some ideas as they were", detail: undoMissText(miss, titleBefore) });
      if (skipped.length) toast({ tone: "warning", title: `${skipped.length} ${skipped.length === 1 ? "idea" : "ideas"} couldn't go back`, detail: "Their window has passed." });
      return !miss.changed.length && !miss.blocked.length && !skipped.length && !restoredNotSnoozed(steps, sent).length;
    } catch (e) {
      // The row budget between requests: the rest keep for a Try again.
      if (e instanceof ApiError && e.status === 429) {
        const rest = steps.slice(at);
        // Counted once its last step went through (a restore-then-snooze isn't back after the restore).
        const done = [...new Set([...(resume?.done ?? []), ...undoDoneIds(steps, sentAt)])];
        // The server's detail says which limit and when (a minute, or the 10-minute row budget). The finally below
        // still warns about ideas restored but not snoozed yet.
        toast({ tone: "warning", title: "Undo stopped", detail: `Undo stopped after ${done.length} of ${changed.length}. ${e.message}`, action: { label: "Try again", onAction: () => void undo(did, changed, before, { steps: rest, done }) } });
        return false;
      }
      toast({ tone: "warning", title: "Undo stopped", detail: e instanceof ApiError && e.status === 409 ? "Someone changed one of these ideas meanwhile. The list is up to date now." : errorMessage(e, "Couldn't undo. Try again.") });
      return false;
    } finally {
      // Shown again whatever Undo managed: the read below puts each one where the server has it.
      unhide(changed.map((c) => c.id));
      const half = restoredNotSnoozed(steps, sent);
      if (half.length) toast({ tone: "warning", title: "Back in To review", detail: backInReviewText(half, titleBefore) });
      void refresh();
    }
  }, [base, zones.brand, unhide, refresh]);

  const openAgent = useOpenAgent();
  const openPlanner = useMemo(() => ({ label: "Open Planner", onAction: () => openAgent("planner") }), [openAgent]);
  /** Offers Undo of what an action moved; false (nothing shown) when nothing moved or nothing can go back. */
  const offerUndo = useCallback((did: IdeaActionKey, changed: readonly UndoChanged[], before: ReadonlyMap<string, Opportunity>): boolean => {
    if (!changed.length || !undoSteps(did, changed, before, zones.brand, new Date()).steps.length) return false;
    const back = { label: "Undo", onAction: () => void undo(did, changed, before) };
    toast(did === "shortlist" ? { tone: "success", title: shortlistedText(changed.length), action: openPlanner, also: back } : { tone: "success", title: doneText(did, changed.length), action: back });
    return true;
  }, [undo, zones.brand, openPlanner]);

  /** Focus the card after this one (or before, at the end), so the keys go on with the next idea. */
  const focusNext = (id: string) => {
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-idea-id]") ?? [])];
    const i = cards.findIndex((c) => c.dataset.ideaId === id);
    const next = cards[i + 1] ?? cards[i - 1];
    if (next) {
      setActiveId(next.dataset.ideaId ?? null);
      next.focus();
    }
  };

  /**
   * One card: PATCH (the server's cap, 120 a minute, is loose enough for quick triage); Undo from what it moved. The
   * list calls act(id, body) and ignores the answer. Review mode passes:
   * - `row`: the idea when it isn't among the list's loaded ones (review fetches its own pages);
   * - `expect`: the status it saw, sent with the PATCH (a 409 when someone changed it meanwhile);
   * - `quiet`: no list read after it, no list error line and no Undo toast (review shows its own line, has its own Undo
   *   for the last decision, and reads once on leaving): without it every decision would refetch page 1, the counts, the
   *   loaded tail and the other lists for a list that is hidden, and fast triage would stack toasts whose Undo review
   *   wouldn't know about.
   */
  const act = useCallback(async (id: string, body: IdeaActionBody, opts: { row?: Opportunity; expect?: IdeaStatus; quiet?: boolean } = {}): Promise<ActResult> => {
    const o = opts.row ?? itemsNow.current?.find((x) => x.id === id);
    if (!o) return { ok: false, status: 0, detail: "That idea isn't in the list any more." };
    const quiet = !!opts.quiet;
    if (!quiet) setError(null);
    setActing((m) => new Map(m).set(id, body.action));
    const leaves = leavesList(tab, body.action);
    const focused = !quiet && (keySnoozeNow.current === id || !!listRef.current?.querySelector(`[data-idea-id="${CSS.escape(id)}"]`)?.contains(document.activeElement));
    keySnoozeNow.current = null;
    if (leaves && focused) focusNext(id);
    if (leaves) hide([id]);
    try {
      // Undo only what the server says it moved, from the status it had there (none: nothing to undo).
      const save = () => request<IdeaBulkResult>(`${base}/opportunities/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(opts.expect ? { ...body, expect: opts.expect } : body) });
      // Snoozing again waits for the server, which works out the day the card shows.
      const r = await (leaves || quiet || body.action === "snooze" ? save() : instantly(id, IDEA_ACTION_TARGET[body.action], save, settled));
      if (!quiet) offerUndo(body.action, r.changed ?? [], new Map([[id, o]]));
      setPicked((p) => (p.has(id) ? new Map([...p].filter(([k]) => k !== id)) : p));
      return { ok: true, changed: r.changed ?? [] };
    } catch (e) {
      if (leaves) unhide([id]);
      const conflict = e instanceof ApiError && e.status === 409;
      if (!quiet) setError(conflict ? "That idea changed meanwhile (planned, waiting in a workflow, or past its window). The list is up to date now." : errorMessage(e, "Couldn't update that idea. Your role may not allow it."));
      return { ok: false, status: e instanceof ApiError ? e.status : 0, detail: conflict ? (e as ApiError).message : errorMessage(e, "Couldn't update that idea. Your role may not allow it.") };
    } finally {
      setActing((m) => { const n = new Map(m); n.delete(id); return n; });
      if (!quiet) void refresh();
    }
  }, [tab, base, hide, unhide, refresh, settled, instantly, offerUndo]);

  /*
   * Review mode: in place of the toolbar and the list, which stay mounted and hidden (their pages, the poll and the
   * scroll offset survive; the bulk bar stays, so Plan's open dialog does too). Its decisions are quiet (no list read
   * each); leaving reads once, restores the scroll offset and focuses the card review was on. Closing the drawer
   * mid-review reads at once instead, so the other panels catch up.
   */
  const [review, setReview] = useState<ReviewStart | null>(null);
  // The drawer's scroll offset when review opened, put back on leaving.
  const savedScroll = useRef<number | null>(null);
  const reviewBtnRef = useRef<HTMLButtonElement>(null);
  const reviewDirty = useRef(false);
  const leftReview = useRef<ReviewLeft | null>(null);
  // What this review shortlisted (and didn't undo), said once on leaving: a toast per decision would stack.
  const reviewShortlisted = useRef(new Set<string>());
  const reviewAct = useCallback(async (id: string, body: IdeaActionBody, opts: { row: Opportunity; expect: IdeaStatus; quiet: true }) => {
    reviewDirty.current = true;
    const r = await act(id, body, opts);
    if (r.ok && r.changed.length) reviewShortlisted.current[body.action === "shortlist" ? "add" : "delete"](id);
    return r;
  }, [act]);
  const reviewUndo = useCallback(async (did: IdeaActionKey, changed: readonly UndoChanged[], before: ReadonlyMap<string, Opportunity>) => {
    const back = await undo(did, changed, before);
    if (back) changed.forEach((c) => reviewShortlisted.current.delete(c.id));
    return back;
  }, [undo]);
  const refreshNow = useRef(refresh);
  refreshNow.current = refresh;
  useEffect(() => () => {
    if (reviewDirty.current) void refreshNow.current(true);
  }, []);
  const leaveReview = useCallback((left: ReviewLeft) => {
    leftReview.current = left;
    reviewDirty.current = false;
    setReview(null);
    const n = reviewShortlisted.current.size;
    reviewShortlisted.current.clear();
    if (n) toast({ tone: "success", title: shortlistedText(n), action: openPlanner });
    void refresh();
  }, [refresh, openPlanner]);
  const peekBody = () => rootRef.current?.closest<HTMLElement>("[data-peek-body]") ?? null;
  useEffect(() => {
    const left = leftReview.current;
    if (review || !left) return;
    leftReview.current = null;
    const scroller = peekBody();
    if (scroller && savedScroll.current !== null) scroller.scrollTop = savedScroll.current;
    // The idea review was on, else the next one after it still in the list, else the Review button.
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-idea-id]") ?? [])];
    const card = [left.id, ...left.after].map((id) => cards.find((c) => c.dataset.ideaId === id)).find(Boolean);
    if (!card) return reviewBtnRef.current?.focus();
    setActiveId(card.dataset.ideaId ?? null);
    card.focus({ preventScroll: true });
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [review]);

  const shownIds = useMemo(() => new Set((items ?? []).map((o) => o.id)), [items]);
  const hiddenPicked = [...picked.keys()].filter((id) => !shownIds.has(id)).length;

  /**
   * "All n matching" done: hide what left the list, read again, and offer Undo, except on Window passed (final: those
   * can't go back in play) or when nothing can go back (offerUndo stays silent then).
   */
  const filterDone = (body: IdeaActionBody, r: IdeaFilterResult, expected: number, final: boolean) => {
    if (leavesList(tab, body.action)) hide(r.changed.map((c) => c.id));
    // Out of the selection, as act and bulk do: the bulk bar would otherwise act on them again.
    const gone = new Set(r.changed.map((c) => c.id));
    setPicked((p) => ([...p.keys()].some((k) => gone.has(k)) ? new Map([...p].filter(([k]) => !gone.has(k))) : p));
    const short = filterShortText(r.changed.length, expected);
    if (short) toast({ tone: "warning", title: short });
    if (r.changed.length && (final || !offerUndo(body.action, r.changed, new Map()))) toast({ tone: "success", title: doneText(body.action, r.changed.length) });
    void refresh();
  };

  /** Bulk: all or none (POST opportunities/bulk). A selection that holds ideas these filters hide asks first. */
  const bulk = async (body: IdeaActionBody, confirmed = false) => {
    if (!picked.size) return;
    if (hiddenPicked > 0 && !confirmed) return setConfirm(body);
    setConfirm(null);
    setError(null);
    setBulkBusy(true);
    const before = new Map(picked);
    const ids = [...picked.keys()];
    const leaves = leavesList(tab, body.action);
    if (leaves) hide(ids);
    try {
      const r = await request<IdeaBulkResult>(`${base}/opportunities/bulk`, { method: "POST", body: JSON.stringify({ ids, ...body }) });
      setPicked(new Map());
      setCapNote(null);
      setReasoning(false);
      setReason("");
      offerUndo(body.action, r.changed, before);
      await refresh();
    } catch (e) {
      if (leaves) unhide(ids);
      setError(e instanceof ApiError && (e.status === 404 || e.status === 409) ? refusalText(e.status, problemIds(e.data), titleOf) : errorMessage(e, "Couldn't update these ideas. Your role may not allow it."));
      void refresh();
    } finally {
      setBulkBusy(false);
    }
  };

  const toggle = useCallback((id: string) => {
    const o = itemsNow.current?.find((x) => x.id === id);
    if (!pickedNow.current.has(id) && pickedNow.current.size >= IDEA_BULK_MAX) return setCapNote(pickCapText(IDEA_BULK_MAX, 0));
    setCapNote(null);
    setPicked((p) => {
      const n = new Map(p);
      if (n.has(id)) n.delete(id);
      else if (o) n.set(id, o);
      return n;
    });
  }, []);

  const translate = useCallback(async (id: string) => {
    setError(null);
    setTranslating(id);
    try {
      const m = await translateIdeas(base, [id]);
      setTranslations((t) => new Map([...t, ...m]));
      setShownTranslated((s) => new Set(s).add(id));
    } catch (e) {
      setError(errorMessage(e, "Couldn't translate the idea. Try again."));
    } finally {
      setTranslating(null);
    }
  }, [base]);
  const showOriginal = useCallback((id: string) => setShownTranslated((s) => { const n = new Set(s); n.delete(id); return n; }), []);
  // The parent's handler, read through a ref, so the memoised cards get the same function on every render.
  const onOpenPostNow = useRef(onOpenPost);
  onOpenPostNow.current = onOpenPost;
  const openPost = useCallback((id: string) => onOpenPostNow.current(id), []);

  // "Plan post": out of this tab (and the selection) once its posts are on the calendar.
  const onPlanned = useCallback((id: string) => {
    if (tab !== "planned") hide([id]);
    reviewShortlisted.current.delete(id);
    setPicked((p) => (p.has(id) ? new Map([...p].filter(([k]) => k !== id)) : p));
    void refresh();
  }, [tab, hide, refresh]);
  const { plan: planPost, dialog: planDialog } = usePlanPost({ base, perms, onOpenPost: openPost, onPlanned, onMoved: refresh, focusId: "scout-ideas-root" });

  // The list's keys (plan 1d): on the list, for the focused card only (listKey ignores fields, buttons, menus, IME).
  const onKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const card = e.target instanceof HTMLElement && e.target.matches("[data-idea-id]") ? e.target : null;
    const k = listKey(e, !!card);
    if (!k || !card) return;
    const id = card.dataset.ideaId!;
    const o = items?.find((x) => x.id === id);
    e.preventDefault();
    if (k === "next" || k === "prev") {
      const sib = (k === "next" ? card.nextElementSibling : card.previousElementSibling) as HTMLElement | null;
      if (sib?.dataset.ideaId) {
        setActiveId(sib.dataset.ideaId);
        sib.focus();
      }
      return;
    }
    if (k === "expand") return card.querySelector<HTMLElement>("[data-idea-expand]")?.click();
    if (k === "select") return card.querySelector<HTMLElement>("[data-idea-select]")?.click();
    if (!canDecide || !o || bulkBusy || acting.has(id) || (k !== "shortlist" && k !== "dismiss" && k !== "snooze")) return;
    // Only what the card itself offers (a planned or held idea takes none).
    const d = keyDecision(k, (card.dataset.ideaActions ?? "").split(" "));
    if (!d) return;
    if (d.kind === "act") return void act(id, d.body);
    keySnoozeNow.current = id;
    setKeySnooze(id);
  };

  const facets = ideas.facets;
  const tabs = facets?.tabs;
  const total = ideas.total ?? items?.length ?? 0;
  const shownCount = items?.length ?? 0;
  const shownTotal = Math.max(total - ideas.hiddenCount, shownCount);
  const count = countText(shownCount, shownTotal, ideas.hasMore);
  const filtered = !!(filter.q || narrowCount(filter) || filter.platforms.length);
  /** Review from the focused card (the list's tab stop), else the first; the tab's total at entry stays fixed. */
  const startReview = () => {
    if (!items?.length) return;
    const from = Math.max(0, items.findIndex((o) => o.id === activeId));
    savedScroll.current = peekBody()?.scrollTop ?? null;
    setReview({ rows: items.slice(from), startOffset: from, cursor: ideas.nextCursor, total: shownTotal });
  };
  const clearFilters = () => set({ status: filter.status, platforms: [], sort: filter.sort });

  // Plan: the selection's plannable ideas, else the shortlisted ones no workflow holds (facets, never the loaded rows).
  // The checkboxes and Select visible pick by ideaPickable; Plan counts the picked ones plannableNow (shared ideaPlannable).
  const nowMs = Date.now();
  const pickBy = { decide: canDecide, plan: canPlan };
  const plannable = [...picked.values()].filter((o) => plannableNow(o, nowMs));
  const selectVisible = () => {
    const r = pickUpTo(picked, (items ?? []).filter((o) => ideaPickable(o, pickBy, nowMs)), IDEA_BULK_MAX);
    setPicked(r.picked);
    setCapNote(r.left > 0 || r.picked.size >= IDEA_BULK_MAX ? pickCapText(IDEA_BULK_MAX, r.left) : null);
  };
  const clearPicked = () => {
    setPicked(new Map());
    setConfirm(null);
    setReasoning(false);
    setCapNote(null);
  };
  const gate = planGate(plannable.length, facets?.shortlistedFree ?? 0, MAX_WORKFLOW_IDEAS);
  const preview = postPreview(plannable, MAX_WORKFLOW_POSTS);
  // Kept once shown: the Planner marks its ideas planned, and unmounting the wizard would close its open workflow
  // dialog just as the plan is ready for review.
  const [barShown, setBarShown] = useState(false);
  const wantBar = picked.size > 0 || (canPlan && !gate.disabled);
  useEffect(() => {
    if (wantBar) setBarShown(true);
  }, [wantBar]);
  const firstId = items?.[0]?.id ?? null;
  const tabStop = activeId && shownIds.has(activeId) ? activeId : firstId;
  const barVisible = (barShown || wantBar) && (canDecide || canPlan);
  // The bulk bar's height on the list's root: Jump to top sits above it (inside the drawer only this one applies: the
  // peek already ends above --unsaved-bar-h).
  useBarHeightVar("--ideas-bar-h", barRef, barVisible, rootRef);

  // Load on scroll: never moves focus; off while anything is loading or settling, and at AUTO_LOAD_MAX (the button stays).
  // Off during review: review fetches its own pages, and every list page would make each later action refetch the tail.
  const sentinelRef = useLoadOnScroll(!review && autoLoadOn({ hasMore: ideas.hasMore, more: ideas.more, updating: ideas.updating, settling: ideas.settling, loaded: ideas.loaded, failed: ideas.failed }), ideas.loadMore);
  const atCap = ideas.hasMore && ideas.loaded >= AUTO_LOAD_MAX;
  /**
   * After Jump to top: the first card becomes the list's tab stop and takes focus (a card focused further down would
   * pull the next key press back there), or the search field when there is none; never scrolls.
   */
  const focusTop = useCallback(() => {
    const first = listRef.current?.querySelector<HTMLElement>("[data-idea-id]");
    if (first) setActiveId(first.dataset.ideaId ?? null);
    (first ?? rootRef.current?.querySelector<HTMLElement>('input[type="search"]'))?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={rootRef} id="scout-ideas-root" className="flex min-h-full flex-col outline-none">
      {planDialog}
      {review && (
        <IdeaReview
          base={base}
          filter={filter}
          tab={tab}
          start={review}
          rowsNow={items}
          totalNow={ideas.total}
          act={reviewAct}
          undo={reviewUndo}
          onPlan={planPost}
          onLeave={leaveReview}
          canDecide={canDecide}
          canRead={canRead}
          zone={zones.brand}
          fmt={fmt}
          translations={translations}
          shownTranslated={shownTranslated}
          translating={translating}
          onTranslate={translate}
          onShowOriginal={showOriginal}
          onOpenPost={openPost}
        />
      )}
      {/* Pinned inside the drawer's scroll: the tabs, counts, search and filters stay in view. Hidden during review. */}
      <div hidden={!!review} className="sticky top-0 z-10 flex flex-col gap-2 bg-card pb-2">
        <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
          <SegmentedRadios label="Ideas" name="scout-ideas-tab" size="sm" value={tab} onChange={setTab} options={TABS.map((t) => ({ ...t, count: tabs?.[t.value] }))} />
        </div>
        {facets && (
          <p className="text-xs text-muted-foreground">
            {facets.tabs.review} to review · {facets.tabs.shortlisted} shortlisted · {facets.stale} stale
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={filter.q ?? ""} onChange={setQ} />
          <FilterSelect
            label="Sort"
            value={filter.sort && filter.sort !== "fit" ? filter.sort : ""}
            onChange={(v) => set({ ...filter, sort: (v || "fit") as IdeaSort })}
            options={[
              // Best first: Scout's advice, then a live catalogue product, then Scout's ranking (sort=fit, owner Q1/Q2).
              { value: "", label: "Best first" },
              { value: "best", label: "Scout’s ranking" },
              { value: "recent", label: "Recently found" },
              // NEW ideas only on the server: To review alone.
              { value: "overlooked", label: "Previously overlooked", disabled: tab !== "review" },
            ]}
          />
          <NarrowMenu filter={filter} set={set} products={products} />
          <PlatformFilter options={platformOptions(facets ?? null, filter.platforms)} selected={filter.platforms} onChange={(platforms) => set({ ...filter, platforms })} />
          <SegmentedRadios label="Show ideas as" name="scout-ideas-view" size="sm" value={view} onChange={pickView} options={VIEWS} />
        </div>
        {/* The logo chips show the selection (pressed), so the drawer has no "Active filters" row (owner, Q10). */}
        <PlatformQuickChips options={platformOptions(facets ?? null, filter.platforms)} selected={filter.platforms} onChange={(platforms) => set({ ...filter, platforms })} />
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {/* First in the count row under the toolbar (which wraps), not beside the search field, so it never squeezes it. */}
          {canDecide && shownCount > 0 && (
            <Button ref={reviewBtnRef} size="sm" variant="secondary" onClick={startReview} className="pointer-coarse:min-h-11">
              Review ideas ({shownTotal})
            </Button>
          )}
          {(count || ideas.updating) && (
            <span className="tabular-nums">
              {items && count}
              {ideas.updating && (count ? " · updating…" : "Updating…")}
            </span>
          )}
          {canSelect && shownCount > 0 && (
            <button type="button" className="underline underline-offset-2 hover:text-foreground pointer-coarse:min-h-11" onClick={selectVisible}>
              Select visible
            </button>
          )}
          {canDecide && tab !== "planned" && shownCount > 0 && <IdeasFilterBulk base={base} filter={filter} product={products.find((p) => p.id === filter.product)?.title} total={shownTotal} zone={zones.brand} onDone={filterDone} />}
          {filtered && (
            <button type="button" className="underline underline-offset-2 hover:text-foreground pointer-coarse:min-h-11" onClick={clearFilters}>
              Clear filters
            </button>
          )}
          <span id="scout-ideas-keys" className="ml-auto hidden sm:inline">Keys: ↑ ↓ move · S shortlist · Z snooze · D dismiss · Enter details · X select</span>
        </div>
        <p role="status" className="sr-only">{ideas.updating || !items ? "" : ideasAnnouncement(total, shownCount)}</p>
        {capNote && <p role="status" className="text-xs text-muted-foreground">{capNote}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>

      <div hidden={!!review} className="flex-1">
        {!items ? (
          ideas.failed ? <LoadFailed what="ideas" onRetry={ideas.reload} /> : <ListSkeleton label="Loading ideas" rows={3} />
        ) : ideas.failed && ideas.updating ? (
          <LoadFailed what="the ideas for these filters" onRetry={ideas.reload} />
        ) : items.length === 0 ? (
          <div className="flex flex-col items-start gap-3 py-6">
            <p className="text-sm text-muted-foreground">{filtered ? "No ideas match these filters." : EMPTY[tab]}</p>
            {filtered && <Button size="sm" variant="secondary" onClick={clearFilters}>Clear filters</Button>}
          </div>
        ) : (
          <>
            {ideas.failed && <p role="status" className="pb-2 text-xs text-muted-foreground">Couldn&rsquo;t refresh. Showing the last update.</p>}
            {/* Held until the saved Cards / Lines is read (one frame), the sentinel too, so it can't load a page meanwhile. */}
            {!viewRead ? <ListSkeleton label="Loading ideas" rows={3} /> : <ul ref={listRef} aria-label="Ideas" aria-describedby="scout-ideas-keys" aria-busy={ideas.updating || ideas.more === "loading"} onKeyDown={onKeyDown} className={cn("flex flex-col gap-2 pb-4 transition-opacity motion-reduce:transition-none", ideas.updating && "opacity-60")}>
              {items.map((o) => (
                <IdeaCard
                  key={o.id}
                  o={o}
                  t={shownTranslated.has(o.id) ? translations.get(o.id) : undefined}
                  canSelect={canSelect}
                  canPlan={canPlan}
                  selected={picked.has(o.id)}
                  onToggle={toggle}
                  canDecide={canDecide}
                  canRead={canRead}
                  busy={acting.get(o.id) ?? null}
                  locked={bulkBusy}
                  onAction={act}
                  onPlan={planPost}
                  lifecycle
                  translating={translating === o.id}
                  onTranslate={translate}
                  onShowOriginal={showOriginal}
                  onOpenPost={openPost}
                  fmt={fmt}
                  zone={zones.brand}
                  tabIndex={o.id === tabStop ? 0 : -1}
                  onFocusCard={setActiveId}
                  snoozeMenuOpen={keySnooze === o.id}
                  onSnoozeMenuClosed={closeKeySnooze}
                  compact={view === "lines"}
                />
              ))}
            </ul>}
            {viewRead && <div ref={sentinelRef} aria-hidden data-ideas-sentinel className="h-px" />}
            {ideas.hasMore && (
              <div className="flex flex-wrap items-center gap-2 pb-4">
                <Button size="sm" variant="secondary" onClick={() => void ideas.loadMore()} disabled={ideas.more === "loading"}>
                  {ideas.more === "loading" ? "Loading…" : "Load more"}
                  {ideas.more !== "loading" && <span className="sr-only"> ideas, showing {jumpLabel(shownCount, shownTotal)}</span>}
                </Button>
                {ideas.more === "failed" && <span role="alert" className="text-xs text-destructive">Couldn&rsquo;t load more. Try again.</span>}
                {atCap && ideas.more !== "failed" && <span className="text-xs text-muted-foreground">Scroll loading stops at {AUTO_LOAD_MAX} ideas: load more by hand, or narrow the filters.</span>}
              </div>
            )}
            <JumpToTop label={jumpLabel(shownCount, shownTotal)} onJumped={focusTop} />
          </>
        )}
      </div>

      {barVisible && (
        <div ref={barRef} className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 border-t border-border bg-card px-5 py-3">
          {confirm && (
            <div role="alertdialog" aria-label="Apply to hidden ideas" className="flex flex-wrap items-center gap-2 text-xs">
              <span>{hiddenPicked} of the {picked.size} selected {picked.size === 1 ? "idea isn't" : "ideas aren't"} shown with these filters. Apply to all {picked.size}?</span>
              <Button size="sm" onClick={() => void bulk(confirm, true)}>Apply to {picked.size}</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            </div>
          )}
          {reasoning && (
            <form className="flex flex-col gap-2" onSubmit={(e) => (e.preventDefault(), void bulk(reason.trim() ? { action: "dismiss", reason: reason.trim() } : { action: "dismiss" }))}>
              <label className="text-xs font-medium" htmlFor="scout-dismiss-reason">Why dismiss these? (optional, helps Scout)</label>
              <Textarea id="scout-dismiss-reason" value={reason} maxLength={IDEA_REASON_MAX} rows={2} onChange={(e) => setReason(e.target.value)} className="min-h-16" />
              <span className="flex gap-2">
                <Button size="sm" type="submit" disabled={bulkBusy}>Dismiss {picked.size}</Button>
                <Button size="sm" variant="ghost" type="button" onClick={() => setReasoning(false)}>Cancel</Button>
              </span>
            </form>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
              {picked.size > 0 ? `${picked.size} selected` : `${facets?.shortlistedFree ?? 0} shortlisted`}
              {picked.size > 0 && (
                <button type="button" className="underline underline-offset-2 hover:text-foreground pointer-coarse:min-h-11" onClick={clearPicked}>
                  Clear
                </button>
              )}
            </span>
            {canDecide && picked.size > 0 && !reasoning && (
              <>
                {tab !== "shortlisted" && <Button size="sm" onClick={() => void bulk({ action: "shortlist" })} disabled={bulkBusy}><Check aria-hidden /> Shortlist</Button>}
                {tab !== "review" && <Button size="sm" variant="secondary" onClick={() => void bulk({ action: "restore" })} disabled={bulkBusy}><Undo2 aria-hidden /> Back to review</Button>}
                {/* The server snoozes only open ideas: not from History. */}
                {tab !== "history" && <SnoozeMenu title={`${picked.size} selected`} disabled={bulkBusy} busy={false} zone={zones.brand} onSnooze={(until) => void bulk({ action: "snooze", until })} />}
                <Button size="sm" variant="ghost" onClick={() => setReasoning(true)} disabled={bulkBusy}><X aria-hidden /> Dismiss</Button>
                <Button size="sm" variant="ghost" onClick={() => void bulk({ action: "archive" })} disabled={bulkBusy}><Archive aria-hidden /> Archive</Button>
              </>
            )}
            {canPlan && (
              <span className="ml-auto flex flex-col items-end gap-1">
                <PlanWithAgents base={base} perms={perms} source="web-ideas" ideaIds={plannable.length ? plannable.map((o) => o.id) : undefined} label={gate.label} disabled={gate.disabled} />
                {(gate.why || preview) && <span className="text-xs text-muted-foreground">{gate.why ?? `${preview} · the plan waits for your review`}</span>}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

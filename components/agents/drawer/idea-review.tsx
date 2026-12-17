"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCheck, Undo2 } from "lucide-react";
import { IdeaCard } from "@/components/agents/drawer/idea-card";
import {
  ideaView, keyDecision, leavesList, reviewArrivals, reviewEndText, reviewKey, reviewNext, reviewOutcome, reviewProgress, reviewQueue, statusAfterUndo,
  type ActResult, type IdeaActionBody,
} from "@/components/agents/drawer/idea-actions";
import type { TranslatedIdea } from "@/components/languages/languages";
import { request } from "@/components/settings/api";
import { BackButton } from "@/components/ui/back-button";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { Opportunity } from "@/components/workspace/content-panels";
import { ideasPageUrl, type IdeasFilter } from "@/lib/ideas-filter";
import type { IdeaActionKey, IdeaBulkResult, IdeaStatus, IdeasPage, IdeaTab } from "@/shared";

const SAID: Partial<Record<IdeaActionKey, string>> = { shortlist: "Shortlisted", dismiss: "Dismissed", snooze: "Snoozed", restore: "Moved back to review", archive: "Archived" };
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Where review starts: the list's loaded ideas from the entry card on, its place in the tab, the cursor after them and the tab's total. */
export type ReviewStart = { rows: Opportunity[]; startOffset: number; cursor: string | null; total: number };
/** Where review left off: the idea it was on (the last one at the end) and the ones after it, for the list's focus. */
export type ReviewLeft = { id: string | null; after: string[] };
type Last = { id: string; did: IdeaActionKey; changed: IdeaBulkResult["changed"]; row: Opportunity; leftTab: boolean };

type Props = {
  base: string;
  filter: IdeasFilter;
  tab: IdeaTab;
  start: ReviewStart;
  /** The list's loaded ideas now (a later poll's rows replace the snapshot's), and the server's tab total as last polled. */
  rowsNow: readonly Opportunity[] | null;
  totalNow: number | null;
  act: (id: string, body: IdeaActionBody, opts: { row: Opportunity; expect: IdeaStatus; quiet: true }) => Promise<ActResult>;
  undo: (did: IdeaActionKey, changed: IdeaBulkResult["changed"], before: ReadonlyMap<string, Opportunity>) => Promise<boolean>;
  /** Opens the idea's "Plan post" window; `done` runs once its posts are on the calendar. */
  onPlan?: (id: string, done: () => void) => void;
  onLeave: (left: ReviewLeft) => void;
  canDecide: boolean;
  canRead: boolean;
  zone: string;
  fmt?: (iso: string, style?: "date" | "dayTime") => string;
  translations: ReadonlyMap<string, TranslatedIdea>;
  shownTranslated: ReadonlySet<string>;
  translating: string | null;
  onTranslate: (id: string) => void;
  onShowOriginal: (id: string) => void;
  onOpenPost: (id: string) => void;
};

/**
 * Review mode (plan 2026-12-07-scout-ideas-ux.md, Phase 4): one idea at a time in the drawer, in place of the list,
 * which stays mounted and hidden. Its own queue: the list's loaded ideas from the entry card on, then pages it fetches
 * itself from the list's last cursor (never the list's Load more, whose pages every later action would refetch).
 * Decisions go through the list's act with `quiet` (no list read per decision; one on leaving) and `expect` (a 409 when
 * someone changed the idea meanwhile). Keys on the container only (reviewKey). Undo: the last decision, one level.
 * Ceiling: the queue holds every row walked (a few hundred KB at thousands); the DOM holds one card; pages of 20.
 */
export function IdeaReview({ base, filter, tab, start, rowsNow, totalNow, act, undo, onPlan, onLeave, canDecide, canRead, zone, fmt, translations, shownTranslated, translating, onTranslate, onShowOriginal, onOpenPost }: Props) {
  const [run, setRun] = useState(() => ({ queue: start.rows, startOffset: start.startOffset, total: start.total }));
  const [cursor, setCursor] = useState(start.cursor);
  const [index, setIndex] = useState(0);
  const [decided, setDecided] = useState<ReadonlySet<string>>(new Set());
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  // Ideas a 409 moved past (changed elsewhere, or unable to take the action now): counted apart, never offered again,
  // since review only holds their stale row and would get the same 409.
  const [changedElsewhere, setChangedElsewhere] = useState<ReadonlySet<string>>(new Set());
  // Ideas that arrived meanwhile (reviewArrivals), from the server's total as the list polls it.
  const [arrivals, setArrivals] = useState({ arrived: 0, undone: 0 });
  const [seenTotal, setSeenTotal] = useState(totalNow);
  if (totalNow !== seenTotal) {
    setSeenTotal(totalNow);
    if (totalNow !== null && seenTotal !== null) setArrivals((a) => reviewArrivals(a, seenTotal, totalNow));
  }
  const [last, setLast] = useState<Last | null>(null);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  // An Undo's status for an idea whose list row is older than it (the list reads again after Undo).
  const [undone, setUndone] = useState<ReadonlyMap<string, { status: IdeaStatus; listAt: string | undefined }>>(new Map());
  const rootRef = useRef<HTMLDivElement>(null);
  // Focus the title only after review's own moves (a decision, a key, a button), never on a poll.
  const [moved, setMoved] = useState(0);
  // Where review is now, for a decision's late answer: it moves on only if review is still on that idea.
  const indexNow = useRef(0);

  const queue = run.queue;
  const ids = useMemo(() => queue.map((o) => o.id), [queue]);
  const listRows = useMemo(() => new Map((rowsNow ?? []).map((o) => [o.id, o])), [rowsNow]);
  const rowOf = useCallback((snap: Opportunity): Opportunity => {
    const fresh = listRows.get(snap.id);
    const u = undone.get(snap.id);
    if (u && (!fresh || fresh.updatedAt === u.listAt)) return { ...(fresh ?? snap), status: u.status };
    return fresh ?? snap;
  }, [listRows, undone]);
  const snap = index < queue.length ? queue[index]! : null;
  const row = snap ? rowOf(snap) : null;
  const atEnd = !row;

  const progress = reviewProgress({ startOffset: run.startOffset, index: Math.min(index, Math.max(queue.length - 1, 0)), totalAtEntry: run.total, decided: decided.size, skipped: skipped.size, changed: changedElsewhere.size, arrived: arrivals.arrived });

  // Fetch on when 3 or fewer undecided ideas remain ahead (and at the end, while a cursor is left).
  const ahead = ids.slice(index + 1).filter((id) => !decided.has(id)).length;
  const fetchMore = useCallback(async () => {
    if (!cursor) return;
    setMore("loading");
    try {
      const p = await request<IdeasPage<Opportunity>>(ideasPageUrl(base, filter, cursor));
      setRun((r) => ({ ...r, queue: reviewQueue(r.queue, p.opportunities) }));
      setCursor(p.nextCursor);
      setMore("idle");
    } catch {
      setMore("failed");
    }
  }, [base, filter, cursor]);
  useEffect(() => {
    if (cursor && more === "idle" && ahead <= 3) void fetchMore();
  }, [cursor, more, ahead, fetchMore]);

  const announce = useCallback((prefix: string, at: number, q: readonly Opportunity[]) => {
    const o = q[at];
    setSaid(`${prefix}${o ? `Idea ${run.startOffset + at + 1} of ${Math.max(run.total, run.startOffset + at + 1)}: ${o.title}` : "End of the ideas."}`);
  }, [run.startOffset, run.total]);

  const go = useCallback((to: number, prefix = "") => {
    indexNow.current = to;
    setIndex(to);
    setSnoozeOpen(false);
    setMoved((n) => n + 1);
    announce(prefix, to, queue);
  }, [announce, queue]);

  // At the end, whether the next page is loading or failed: focus follows it (the end screen's button, else review).
  const endState = atEnd ? more : "";
  useEffect(() => {
    // Focus: the idea's title after a move; at the end the Back to the list button, else review's container, so its
    // keys (Esc included) keep working while a page loads (on entry too: moved starts at 0).
    const el = rootRef.current?.querySelector<HTMLElement>(atEnd ? "[data-review-back]" : "[data-review-title]") ?? rootRef.current;
    el?.focus({ preventScroll: false });
    // Only on review's own moves and at the end's changes; a fetch at the end moves focus to the new title as well.
  }, [moved, atEnd, endState]);

  const next = useCallback(() => {
    if (!row) return;
    if (!decided.has(row.id) && !changedElsewhere.has(row.id)) setSkipped((s) => new Set(s).add(row.id));
    go(reviewNext(ids, index, decided));
  }, [row, decided, changedElsewhere, ids, index, go]);
  const prev = useCallback(() => {
    const to = reviewNext(ids, Math.min(index, ids.length), decided, -1);
    if (to !== index) go(to);
  }, [ids, index, decided, go]);

  const decide = useCallback(async (body: IdeaActionBody) => {
    if (!row || busy) return;
    setBusy(true);
    setLine(null);
    const at = index;
    const r = await act(row.id, body, { row, expect: row.status, quiet: true });
    setBusy(false);
    const out = reviewOutcome(r);
    const nowDecided = new Set(decided);
    if (out.decided && r.ok) {
      nowDecided.add(row.id);
      setDecided(nowDecided);
      setSkipped((s) => { const n = new Set(s); n.delete(row.id); return n; });
      const leaves = leavesList(tab, body.action);
      // Nothing moved (it was there already): nothing to undo.
      setLast(r.changed.length ? { id: row.id, did: body.action, changed: r.changed, row, leftTab: leaves } : null);
    } else if (out.move) {
      setSkipped((s) => { const n = new Set(s); n.delete(row.id); return n; });
      setChangedElsewhere((s) => new Set(s).add(row.id));
    }
    setLine(out.message);
    // Only from where it was sent: review never moves while a decision is out (keys and buttons wait), but if it did,
    // a late answer must not pull it back.
    if (out.move && indexNow.current === at) go(reviewNext(ids, at, nowDecided), out.decided ? `${SAID[body.action] ?? "Done"}. ` : "");
  }, [row, busy, act, decided, tab, ids, index, go]);
  const onAction = useCallback((_id: string, body: IdeaActionBody) => void decide(body), [decide]);
  /** Planned from here: decided, and on to the next one. Undo doesn't reach it: its posts are cancelled on the calendar. */
  const planRow = useCallback((id: string) => onPlan?.(id, () => {
    const nowDecided = new Set(decided).add(id);
    setDecided(nowDecided);
    setSkipped((s) => { const n = new Set(s); n.delete(id); return n; });
    setLast(null);
    setLine(null);
    go(reviewNext(ids, index, nowDecided), "Planned. ");
  }), [onPlan, decided, ids, index, go]);
  const closeSnooze = useCallback(() => setSnoozeOpen(false), []);

  /** Undo the last decision: back as the current idea when it went back; else review stays (Undo's toast says why). */
  const undoLast = useCallback(async () => {
    if (!last || busy) return;
    const l = last;
    setLast(null);
    setBusy(true);
    setLine(null);
    const back = await undo(l.did, l.changed, new Map([[l.id, l.row]]));
    setBusy(false);
    if (!back) return setLine("Undo left this idea as it was.");
    setDecided((d) => { const n = new Set(d); n.delete(l.id); return n; });
    // Back in the tab: the total's rise it causes on the next poll is not an arrival.
    if (l.leftTab) setArrivals((a) => ({ ...a, undone: a.undone + 1 }));
    // The status Undo left wins over the list's row until a read newer than the decided row brings it.
    setUndone((m) => new Map(m).set(l.id, { status: statusAfterUndo(l.did, l.changed, new Map([[l.id, l.row]]), zone, new Date(), l.id), listAt: l.row.updatedAt }));
    const at = ids.indexOf(l.id);
    if (at >= 0) go(at, "Undone. ");
  }, [last, busy, undo, zone, ids, go]);

  /** Back to the list at the idea review is on; from the end screen, the last idea walked that wasn't decided. */
  const leave = useCallback(() => {
    const at = index < queue.length ? index : reviewNext(ids, queue.length, decided, -1);
    onLeave({ id: queue[at]?.id ?? null, after: ids.slice(at + 1) });
  }, [index, queue, ids, decided, onLeave]);

  const againSkipped = () => {
    const rows = queue.filter((o) => skipped.has(o.id) && !decided.has(o.id));
    setRun({ queue: rows, startOffset: 0, total: rows.length });
    setCursor(null);
    indexNow.current = 0;
    setIndex(0);
    setDecided(new Set());
    setSkipped(new Set());
    setChangedElsewhere(new Set());
    setArrivals({ arrived: 0, undone: 0 });
    setLast(null);
    setLine(null);
    setMoved((n) => n + 1);
    announce("", 0, rows);
  };

  const mac = isMac();
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const field = !!t.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
    // A portalled menu's keys bubble here through React but aren't in review's DOM.
    const where = field || !e.currentTarget.contains(t) ? "field" : t === e.currentTarget || t.matches("[data-review-title]") ? "target" : "inside";
    const k = reviewKey({ key: e.key, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, defaultPrevented: e.defaultPrevented }, where);
    if (!k) return;
    if (k === "undo") {
      // Prevented only when there is a decision to undo: else the browser keeps the key.
      if (!last || busy) return;
      e.preventDefault();
      return void undoLast();
    }
    e.preventDefault();
    if (k === "leave") return leave();
    // As the buttons: no move while a decision is out.
    if ((k === "next" || k === "prev") && busy) return;
    if (k === "next") return next();
    if (k === "prev") return prev();
    if (!row || !canDecide || busy) return;
    const d = keyDecision(k, ideaView(row, Date.now()).actions);
    if (!d) return;
    if (d.kind === "act") return void decide(d.body);
    setSnoozeOpen(true);
  };

  const ended = atEnd && !cursor;
  return (
    <div ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown} aria-label="Review ideas" role="region" className="flex min-h-full flex-col gap-3 outline-none">
      <div className="sticky top-0 z-10 flex flex-col gap-1.5 bg-card pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <BackButton onClick={leave} label="Back to the list" />
          <span className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => void undoLast()} disabled={!last || busy}><Undo2 aria-hidden /> Undo</Button>
            {!ended && (
              <>
                <Button size="icon" variant="ghost" aria-label="Previous idea" onClick={prev} disabled={busy || reviewNext(ids, Math.min(index, ids.length), decided, -1) === index} className="size-8 pointer-coarse:size-11"><ArrowLeft aria-hidden /></Button>
                <Button size="icon" variant="ghost" aria-label="Next idea" onClick={next} disabled={busy || atEnd} className="size-8 pointer-coarse:size-11"><ArrowRight aria-hidden /></Button>
              </>
            )}
          </span>
        </div>
        {!ended && (
          <>
            <p className="text-sm font-medium tabular-nums">{progress.place}</p>
            <p className="text-xs text-muted-foreground tabular-nums">{progress.tally}</p>
          </>
        )}
        {progress.arrived && <p className="text-xs text-muted-foreground">{progress.arrived}</p>}
        <p id="scout-review-keys" className="hidden text-xs text-muted-foreground sm:block">Keys: ← → move · S shortlist · Z snooze · D dismiss · {mac ? "⌘Z" : "Ctrl+Z"} undo · Esc back to list</p>
        {line && <p role="alert" className="text-sm text-destructive">{line}</p>}
        <p role="status" className="sr-only">{said}</p>
      </div>

      {row ? (
        <div key={row.id} className="review-fade-in">
          <IdeaCard
            mode="review"
            o={row}
            t={shownTranslated.has(row.id) ? translations.get(row.id) : undefined}
            canSelect={false}
            selected={false}
            onToggle={noop}
            canDecide={canDecide}
            canRead={canRead}
            busy={null}
            locked={busy}
            onAction={onAction}
            onPlan={onPlan && planRow}
            lifecycle
            translating={translating === row.id}
            onTranslate={onTranslate}
            onShowOriginal={onShowOriginal}
            onOpenPost={onOpenPost}
            fmt={fmt}
            zone={zone}
            snoozeMenuOpen={snoozeOpen}
            onSnoozeMenuClosed={closeSnooze}
          />
        </div>
      ) : cursor ? (
        <div className="flex flex-wrap items-center gap-2 py-6 text-sm text-muted-foreground">
          {more === "failed" ? (
            <>
              <span role="alert" className="text-destructive">Couldn&rsquo;t load more ideas. Try again.</span>
              <Button size="sm" variant="secondary" onClick={() => void fetchMore()}>Retry</Button>
              <Button size="sm" variant="ghost" data-review-back onClick={leave}>Back to the list</Button>
            </>
          ) : (
            <span>Loading more ideas…</span>
          )}
        </div>
      ) : (
        <EmptyState
          icon={CheckCheck}
          className="rounded-inset"
          title="That's every idea"
          headingId="scout-review-end"
          description={reviewEndText({ startOffset: run.startOffset, totalAtEntry: run.total, decided: decided.size, skipped: skipped.size, changed: changedElsewhere.size })}
          action={
            <span className="flex flex-wrap gap-2">
              <Button size="sm" data-review-back onClick={leave}>Back to the list</Button>
              {skipped.size > 0 && <Button size="sm" variant="secondary" onClick={againSkipped}>Review the skipped ones</Button>}
            </span>
          }
        />
      )}
      {more === "failed" && row && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
          Couldn&rsquo;t load more ideas. Try again.
          <Button size="sm" variant="ghost" onClick={() => void fetchMore()}>Retry</Button>
        </p>
      )}
    </div>
  );
}

const noop = () => {};

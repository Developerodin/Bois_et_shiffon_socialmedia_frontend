"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { FixProblem } from "@/components/data/fix-problem";
import { Button } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, errorMessage } from "@/components/settings/api";
import { rememberFocus } from "@/components/settings/return-focus";
import { liveCause } from "@/lib/known-problem";
import { bothTimes, type Zones } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";
import type { AccountProblemId } from "@/shared";

export const selectClass =
  "h-9 w-full rounded-control border border-control bg-card px-3 text-sm pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

/**
 * `rowClass`: each row's height (default h-16), as tall as the rows the list will show. Settings' tabs have their own
 * (settings-skeletons.tsx).
 */
export function ListSkeleton({ label, rows = 3, rowClass = "h-16" }: { label: string; rows?: number; rowClass?: string }) {
  return (
    <div role="status" className="flex flex-col gap-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className={cn(rowClass, "animate-pulse bg-border motion-reduce:animate-none rounded-2xl")}
        />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** A loading area drawn by its own skeleton (settings-skeletons.tsx): one status that says only the words. */
export function LoadingArea({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <div aria-hidden="true" className={className}>{children}</div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Fades data in where its skeleton was (opacity only). Data there from the start (the tab cache) has no wrapper and no fade. */
function Arrive({ loading, children }: { loading: boolean; children: ReactNode }) {
  const [waited] = useState(loading);
  return waited ? <div className={loading ? undefined : "review-fade-in"}>{children}</div> : children;
}

/** For a load that reads an account live, how its window is offered (FixProblem's props). */
export type LiveFix = Pick<Parameters<typeof FixProblem>[0], "canManage" | "pick" | "adAccount" | "onReconnect">;

/**
 * `problem`: for a load that reads an account live, the `cause` in its error (useLoad) is said instead of `message`,
 * with how to fix it. `said`: the cause the page's sync line says already, so it isn't explained twice.
 */
export function LoadError({ message, onRetry, problem }: { message: string; onRetry: () => void; problem?: LiveFix & { cause?: AccountProblemId; said?: AccountProblemId } }) {
  const { cause, said, ...fix } = problem ?? { canManage: false };
  const box = useRef<HTMLDivElement>(null);
  // Try again worked: its button goes, and the focus with it, so it moves to the page instead of being lost.
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      if (el?.contains(document.activeElement)) setTimeout(() => document.activeElement === document.body && document.getElementById("content")?.focus({ preventScroll: true }));
    };
  }, []);
  return (
    <div
      ref={box}
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-inset border border-destructive/40 bg-destructive/5 px-6 py-5"
    >
      {!cause || cause === said ? (
        <p className="text-sm text-foreground">{cause ? "This can't be read either, for the same reason as the last sync (at the top of this page)." : message}</p>
      ) : (
        // No `provider`: the causes whose sentence names one never get here (liveCause).
        <FixProblem {...fix} live cause={cause} provider="The platform" onSync={onRetry} onGone={() => document.getElementById("content")?.focus()} className="text-sm text-foreground" />
      )}
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/** In-app confirmation (replaces window.confirm). Keeps itself open and shows the error if the action fails. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCloseAutoFocus,
  returnFocus,
  confirmVariant = "destructive",
  confirmDisabled = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Inline content only: it is one paragraph. */
  description: ReactNode;
  confirmLabel: string;
  /** The button that closes it without acting. */
  cancelLabel?: string;
  onConfirm: () => Promise<void>;
  /** Where focus goes when it closes; preventDefault() to place it yourself (a dialog opened from code has no trigger to return to). */
  onCloseAutoFocus?: (event: Event) => void;
  /**
   * For a confirm opened from code (no trigger for Radix to return to): when it closes, focus goes back to the control
   * that opened it, or to `fallbackId` if that one is gone. `removed`: confirming takes the opener's row away, so focus
   * goes to the next row instead, else to this heading (rememberFocus). Not with onCloseAutoFocus.
   */
  returnFocus?: { fallbackId: string; removed?: string };
  /** The confirm button's look: red for a loss of access or data (the default), ink for a step that loses nothing. */
  confirmVariant?: "destructive" | "default";
  /** Nothing to confirm yet (a choice still to make in `children`). */
  confirmDisabled?: boolean;
  /** A choice the action needs, between the description and the buttons. */
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      if (returnFocus?.removed) {
        // Now, while the row is still there; nothing more on close.
        restoreFocus.current?.({ removed: returnFocus.removed });
        restoreFocus.current = null;
      }
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent
        // Radix calls this before it moves the focus in, so the opener still has it.
        onOpenAutoFocus={returnFocus && (() => void (restoreFocus.current = rememberFocus(returnFocus.fallbackId)))}
        onCloseAutoFocus={returnFocus ? () => void restoreFocus.current?.() : onCloseAutoFocus}
      >
        {/* A long e-mail or name breaks instead of widening the dialog. */}
        <DialogHeader className="[overflow-wrap:anywhere]">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <p aria-live="polite" className="min-h-0 text-sm text-destructive empty:hidden">
          {error}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} onClick={run} disabled={busy || confirmDisabled}>
            {busy ? "Working…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The brand's day of `iso` ("4 Dec 2026"); `zones` from useBrandTimes (null base there: the viewer's day). */
export function formatDate(iso: string, zones: Zones) {
  return Number.isNaN(Date.parse(iso)) ? "—" : bothTimes(iso, zones, "date");
}

export type Load<T> =
  | { kind: "loading" }
  | { kind: "ready"; data: T }
  | { kind: "forbidden" }
  /** `cause`: why an account couldn't be read, for LoadError's `problem`. */
  | { kind: "error"; message: string; cause?: AccountProblemId };

/**
 * What a finished fetch leaves on screen. `quiet` (a poll, or the refresh after a cache hit): a failure keeps the ready
 * data already shown instead of the error. A 403 always shows, since it won't pass on its own.
 */
export function settleLoad<T>(prev: Load<T>, outcome: { ok: true; data: T } | { ok: false; error: unknown }, quiet: boolean): Load<T> {
  if (outcome.ok) return { kind: "ready", data: outcome.data };
  if (outcome.error instanceof ApiError && outcome.error.status === 403) return { kind: "forbidden" };
  return quiet && prev.kind === "ready" ? prev : { kind: "error", message: errorMessage(outcome.error, "Couldn't load this. Try again."), cause: outcome.error instanceof ApiError ? liveCause(outcome.error.data) : undefined };
}

/**
 * The last data of each Settings load, kept while the board is mounted (owner A10: switching tabs shows the last data
 * at once and refreshes quietly). The board provides one Map; only a useLoad given a `cacheKey` reads or writes it.
 * It dies with the board (leaving Settings, signing out). Ceiling: one entry per tab and business visited, never evicted.
 * Key format: `<load>:<workspaceId>:<brandId or ->` (`invitations:w1:-`, `languages:w1:b1`).
 * Not useJob's response store (components/workspace/use-job.ts), which is app-wide, keyed by URL and for polled jobs.
 */
export const LoadCacheContext = createContext<Map<string, unknown> | null>(null);

/**
 * Fetch on mount / when `fetcher` changes; `reload` refetches without flashing the skeleton. `poll` is the same for a
 * background read nobody asked for: if it fails, the last ready data stays on screen instead of the error (the next
 * poll tries again). A 403 still shows, since it won't pass on its own.
 * `cacheKey` (inside a LoadCacheContext): a cached answer shows at once (`ready`) and the fetch runs as a quiet refresh;
 * every ready answer is cached, a 403 drops the entry. Name the workspace and business in the key, so a switch never
 * shows another's data. Without a provider or a key, nothing is cached.
 * Writers: after a save, call `set(data)` with the save's answer (it shows and caches it, and drops any older read
 * still in flight), or `reload()` to read again. Otherwise switching back shows the data from before the save.
 */
export function useLoad<T>(fetcher: (() => Promise<T>) | null, options?: { cacheKey?: string }) {
  const cache = useContext(LoadCacheContext);
  const key = cache && options?.cacheKey ? options.cacheKey : null;
  // True while the state shown came from the cache and no fetch has settled since: that fetch is a quiet refresh.
  // A ref, not "has the cache got it" at fetch time, so React's dev double effect still treats it as quiet.
  const fromCacheRef = useRef(false);
  const fromCache = (k: string | null): Load<T> => {
    const hit = k !== null && !!cache?.has(k);
    fromCacheRef.current = hit;
    return hit ? { kind: "ready", data: cache!.get(k!) as T } : { kind: "loading" };
  };
  const [state, setState] = useState<Load<T>>(() => fromCache(key));
  // A new key (another business or workspace) shows its own cached data, else the skeleton: never the last key's data.
  const [shownKey, setShownKey] = useState(key);
  if (shownKey !== key) {
    setShownKey(key);
    setState(fromCache(key));
  }
  const [nonce, setNonce] = useState(0);
  const quiet = useRef(false);
  // Bumped by set(): an answer to a fetch started before it is older than the data set, and is dropped.
  const generation = useRef(0);
  useEffect(() => {
    if (!fetcher) return;
    let cancelled = false;
    const keep = quiet.current || fromCacheRef.current;
    quiet.current = false;
    const started = generation.current;
    const current = () => !cancelled && started === generation.current;
    fetcher().then(
      (data) => {
        if (!current()) return;
        fromCacheRef.current = false;
        if (key !== null) cache?.set(key, data);
        setState((s) => settleLoad(s, { ok: true, data }, keep));
      },
      (error: unknown) => {
        if (!current()) return;
        fromCacheRef.current = false;
        if (key !== null && error instanceof ApiError && error.status === 403) cache?.delete(key);
        setState((s) => settleLoad(s, { ok: false, error }, keep));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetcher, nonce, key, cache]);
  /** The caller's own write answered with the new data (a save): show it and cache it now, with no second read. */
  const set = useCallback(
    (data: T) => {
      generation.current += 1;
      fromCacheRef.current = false;
      if (key !== null) cache?.set(key, data);
      setState({ kind: "ready", data });
    },
    [key, cache],
  );
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const poll = useCallback(() => {
    quiet.current = true;
    setNonce((n) => n + 1);
  }, []);
  // Failed while offline: load again as soon as the connection is back.
  const failed = state.kind === "error";
  useEffect(() => {
    if (!failed) return;
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [failed, reload]);
  return { state, reload, poll, set };
}

/**
 * A Settings card around one load: the `PageSection` (its id and `<id>-h` in every state), then `intro` and the body.
 * Loading: the skeleton in the card. Ready: `children(data)` in the card. `className` (e.g. `pb-0` for an inset list)
 * applies to both, so the card's padding doesn't jump when the rows arrive. Empty (`empty` given and the data an empty
 * list), forbidden or failed: the card keeps only its header and `intro`, and the empty state or the error sits below it, never a card in a card (DESIGN_SYSTEM §4).
 */
export function LoadedSection<T>({ id, title, description, actions, className, quiet, state, onRetry, loadingLabel, skeleton, intro, empty, forbidden, children }: {
  id: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** No card of its own (PageSection's `quiet`): the body brings its cards. */
  quiet?: boolean;
  state: Load<T>;
  onRetry: () => void;
  loadingLabel: string;
  /** The body in grey bars (BARS in settings-skeletons.tsx). */
  skeleton: ReactNode;
  /** Text under the header in every state (the Invitations description: owner A5). */
  intro?: ReactNode;
  /** Shown below the card when the data is an empty array (array data only; other data is never "empty"). */
  empty?: ReactNode;
  forbidden: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const ready = state.kind === "ready";
  const isEmpty = ready && empty !== undefined && Array.isArray(state.data) && state.data.length === 0;
  const below =
    state.kind === "forbidden" ? forbidden
    : state.kind === "error" ? <LoadError message={state.message} onRetry={onRetry} />
    : isEmpty ? empty
    : null;
  const content =
    state.kind === "loading" ? <LoadingArea label={loadingLabel}>{skeleton}</LoadingArea>
    : ready && !isEmpty ? children(state.data)
    : null;
  const body = content ? <Arrive loading={state.kind === "loading"}>{content}</Arrive> : null;
  const introText = intro ? <p className="-mt-2 max-w-prose text-sm text-muted-foreground text-pretty">{intro}</p> : null;
  return (
    <>
      <PageSection id={id} title={title} description={description} actions={actions} quiet={quiet} className={(ready && !isEmpty) || state.kind === "loading" ? className : undefined}>
        {introText ? (
          <div className="flex flex-col gap-4">
            {introText}
            {body}
          </div>
        ) : body}
      </PageSection>
      {below}
    </>
  );
}

export type SaveNote = { ok: boolean; text: string };

/**
 * One save at a time for a settings section. `run` does the save and returns the line to show when it worked; a
 * failure shows `errorText` (or the server's message). A second `save()` while one is under way (a double click, or the
 * unsaved bar's Save beside the button) gets the same promise. `save()` resolves true when it worked, false when it
 * failed: saveFromBar reads that. Checks that need no request (nothing changed, a bad field) belong to the caller,
 * before it calls `save`.
 */
export function useSingleSave(run: () => Promise<string>, errorText: string) {
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<SaveNote | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  function save(): Promise<boolean> {
    if (inFlight.current) return inFlight.current;
    const p = (async () => {
      setSaving(true);
      setNote(null);
      try {
        setNote({ ok: true, text: await run() });
        return true;
      } catch (e) {
        setNote({ ok: false, text: errorMessage(e, errorText) });
        return false;
      } finally {
        setSaving(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = p;
    return p;
  }
  return { save, saving, note, setNote };
}

/**
 * A section's Save button, then `children` (Cancel and the like), then either why Save is off (`why`, with `showWhy` and
 * no note to show; the button points at it while it shows) or the last save's note.
 */
export function SaveRow({ label, onSave, saving, canSave, showWhy, why, whyId, note, children }: {
  label: string;
  onSave: () => void;
  saving: boolean;
  /** A save would store something new, and what is typed is valid. */
  canSave: boolean;
  /** Save is off because there is nothing new to store (not because a field is wrong, which says so itself). */
  showWhy: boolean;
  why: string;
  whyId: string;
  note: SaveNote | null;
  children?: ReactNode;
}) {
  const whyShows = showWhy && !note;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button onClick={onSave} disabled={saving || !canSave} aria-describedby={whyShows ? whyId : undefined}>
        {saving ? "Saving…" : label}
      </Button>
      {children}
      {whyShows && (
        <p id={whyId} className="text-xs text-muted-foreground">
          {why}
        </p>
      )}
      {/* Always mounted, so the first "Saved." is read out too; out of the row's layout while empty. */}
      <p role="status" className={note?.ok ? "text-sm text-muted-foreground" : "sr-only"}>{note?.ok ? note.text : ""}</p>
      {note && !note.ok ? <p role="alert" className="text-sm text-destructive">{note.text}</p> : null}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, errorMessage } from "@/components/settings/api";
import { bothTimes, type Zones } from "@/lib/zoned-time";

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

export function SystemLock() {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Lock className="size-3" aria-hidden="true" />
      System role
    </span>
  );
}

export function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="flex flex-col gap-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="h-16 animate-pulse rounded-2xl bg-border motion-reduce:animate-none"
        />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/40 bg-destructive/5 px-6 py-5"
    >
      <p className="text-sm text-foreground">{message}</p>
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  /** The button that closes it without acting. */
  cancelLabel?: string;
  onConfirm: () => Promise<void>;
  /** Where focus goes when it closes; preventDefault() to place it yourself (a dialog opened from code has no trigger to return to). */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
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
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <p aria-live="polite" className="min-h-0 text-sm text-destructive empty:hidden">
          {error}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant="destructive" onClick={run} disabled={busy}>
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
  | { kind: "error"; message: string };

/**
 * Fetch on mount / when `fetcher` changes; `reload` refetches without flashing the skeleton. `poll` is the same for a
 * background read nobody asked for: if it fails, the last ready data stays on screen instead of the error (the next
 * poll tries again). A 403 still shows, since it won't pass on its own.
 */
export function useLoad<T>(fetcher: (() => Promise<T>) | null) {
  const [state, setState] = useState<Load<T>>({ kind: "loading" });
  const [nonce, setNonce] = useState(0);
  const quiet = useRef(false);
  useEffect(() => {
    if (!fetcher) return;
    let cancelled = false;
    const keep = quiet.current;
    quiet.current = false;
    fetcher().then(
      (data) => !cancelled && setState({ kind: "ready", data }),
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) setState({ kind: "forbidden" });
        else {
          const failed: Load<T> = { kind: "error", message: errorMessage(err, "Couldn't load this. Try again.") };
          setState((s) => (keep && s.kind === "ready" ? s : failed));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetcher, nonce]);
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
  return { state, reload, poll };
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
 * A section's Save button, then `children` (Cancel and the like), then either why Save is off (`why`, while nothing
 * changed and no note shows; the button points at it) or the last save's note.
 */
export function SaveRow({ label, onSave, saving, canSave, dirty, why, whyId, note, children }: {
  label: string;
  onSave: () => void;
  saving: boolean;
  /** Something changed and can be saved. */
  canSave: boolean;
  dirty: boolean;
  why: string;
  whyId: string;
  note: SaveNote | null;
  children?: ReactNode;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button onClick={onSave} disabled={saving || !canSave} aria-describedby={!dirty ? whyId : undefined}>
        {saving ? "Saving…" : label}
      </Button>
      {children}
      {!dirty && !note && (
        <p id={whyId} className="text-xs text-muted-foreground">
          {why}
        </p>
      )}
      {note ? (
        <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
          {note.text}
        </p>
      ) : null}
    </div>
  );
}

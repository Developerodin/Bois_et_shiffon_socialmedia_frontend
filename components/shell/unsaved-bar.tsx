"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/settings/shared";
import {
  attachUnsavedHost,
  discardAndReload,
  discardFromBar,
  keepEditing,
  resolvePrompt,
  saveFromBar,
  useUnsavedState,
  type UnsavedEntry,
} from "@/components/context/unsaved";

/** The dialog's sentence: names the editor when only one holds unsaved work. */
export function unsavedDescription(entries: readonly UnsavedEntry[]) {
  const one = entries.length === 1 && entries[0].label !== "this editor" ? ` to ${entries[0].label}` : "";
  return `Your changes${one} aren't saved. If you leave now, they're lost.`;
}

// 44 px targets on touch screens; the bar's buttons sit side by side, so they can't grow taller on a mouse.
const touch = "pointer-coarse:min-h-11";

/** The bar itself, without the store (the shell's UnsavedHost feeds it; a test renders it directly). */
export function UnsavedBarView({
  entries,
  reload,
  busy,
  error,
  onSave,
  onDiscard,
  onDiscardAndReload,
  onKeep,
}: {
  entries: readonly UnsavedEntry[];
  reload: boolean;
  busy: boolean;
  error: string | null;
  onSave: () => void;
  onDiscard: () => void;
  onDiscardAndReload: () => void;
  onKeep: () => void;
}) {
  // Save only when exactly one editor is dirty and it can save; Discard only when every dirty editor can.
  const canSave = entries.length === 1 && entries[0].canSave;
  const canDiscard = entries.length > 0 && entries.every((e) => e.canDiscard);
  return (
    <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-warning" />
          Unsaved changes
        </p>
        <p className="text-xs text-muted-foreground empty:hidden">
          {error ?? (reload ? "Reloading now would lose them." : null)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" className={touch} onClick={onKeep} disabled={busy}>
          Keep editing
        </Button>
        {reload ? (
          <Button type="button" variant="outline" className={touch} onClick={onDiscardAndReload} disabled={busy}>
            Discard and reload
          </Button>
        ) : canDiscard ? (
          <Button type="button" variant="outline" className={touch} onClick={onDiscard} disabled={busy}>
            Discard
          </Button>
        ) : null}
        {canSave && (
          <Button type="button" className={touch} onClick={onSave} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** What the bar says, for screen readers (the only live text: its buttons aren't announced on every change). */
export function unsavedAnnouncement(shown: boolean, reload: boolean, error: string | null) {
  if (!shown) return "";
  return ["Unsaved changes.", error ?? (reload ? "Reloading now would lose them." : null)].filter(Boolean).join(" ");
}

/**
 * The site's "Discard unsaved changes?" dialog, in place of window.confirm. Its answer goes to the store. It opens from
 * code, so Radix has no trigger to return focus to: `returnFocus` (what had focus when it opened, such as a field in a
 * product dialog) gets it back, unless it left the page.
 */
export function UnsavedDialog({ open, reload, entries, returnFocus = null }: { open: boolean; reload: boolean; entries: readonly UnsavedEntry[]; returnFocus?: Element | null }) {
  return (
    <ConfirmDialog
      open={open}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
      }}
      onOpenChange={(next) => !next && resolvePrompt("stay")}
      title="Discard unsaved changes?"
      description={unsavedDescription(entries)}
      confirmLabel={reload ? "Discard and reload" : "Discard changes"}
      cancelLabel="Keep editing"
      onConfirm={async () => resolvePrompt("discard")}
    />
  );
}

/**
 * Mounted once in the shell: the unsaved-changes bar (fixed at the bottom while an editor holds unsaved work) and the
 * site's "Discard unsaved changes?" dialog that every in-app guard opens (components/context/unsaved.ts). The bar's
 * height is published as --unsaved-bar-h, so the shell, the page peek and the toasts end above it instead of under it.
 */
export function UnsavedHost() {
  const router = useRouter();
  const { entries, prompt, reload, dismissed } = useUnsavedState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const shown = entries.length > 0 && !dismissed;
  // Kept after the prompt clears, for the dialog's close (its focus is put back once it has finished closing).
  const [returnFocus, setReturnFocus] = useState<Element | null>(null);
  if (prompt && prompt.returnFocus !== returnFocus) setReturnFocus(prompt.returnFocus);

  useEffect(() => attachUnsavedHost((href) => router.push(href)), [router]);

  useEffect(() => {
    const root = document.documentElement.style;
    const el = barRef.current;
    if (!shown || !el) return void root.setProperty("--unsaved-bar-h", "0px");
    const measure = () => root.setProperty("--unsaved-bar-h", `${el.offsetHeight}px`);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.setProperty("--unsaved-bar-h", "0px");
    };
  }, [shown]);

  // A new set of dirty editors starts without an old error.
  useEffect(() => setError(null), [entries]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!(await saveFromBar())) setError("Couldn't save. The editor shows what to fix.");
    } catch {
      setError("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* Always mounted, so the live region exists before its text arrives and screen readers announce it. */}
      <p aria-live="polite" className="sr-only">
        {unsavedAnnouncement(shown, reload, error)}
      </p>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40">
        {shown && (
          <div
            ref={barRef}
            role="region"
            aria-label="Unsaved changes"
            className="pointer-events-auto border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgb(0_0_0/0.06)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
          >
            <UnsavedBarView
              entries={entries}
              reload={reload}
              busy={busy}
              error={error}
              onSave={save}
              onDiscard={discardFromBar}
              onDiscardAndReload={discardAndReload}
              onKeep={keepEditing}
            />
          </div>
        )}
      </div>
      <UnsavedDialog open={!!prompt} reload={!!prompt?.reload} entries={entries} returnFocus={returnFocus} />
    </>
  );
}

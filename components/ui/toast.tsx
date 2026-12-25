"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "warning";
type ToastAction = { label: string; onAction(): void };
export type ToastInput = { title: string; detail?: string; /** An in-app path ("/..."); anything else is ignored. */ href?: string; tone: ToastTone; /** A button on the toast: pressing it runs the callback and dismisses the toast. */ action?: ToastAction; /** A second button, under the first (Undo under "Open Planner"); only with `action`. */ also?: ToastAction; /** How long it stays, in ms (default 10 s). */ ms?: number; /** The content workflow it is about: not shown while that workflow's window is open. */ workflowId?: string };
type Toast = ToastInput & { id: number };

const MAX = 3;
const DISMISS_MS = 10_000;

let toasts: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
/** The workflow whose window is open (hushWorkflow). */
let openWorkflow: string | null = null;
const emit = () => listeners.forEach((l) => l());

/** Show a toast (the newest three stay). Title, detail are plain text. */
export function toast(t: ToastInput) {
  const id = nextId++;
  if (t.workflowId && t.workflowId === openWorkflow) return id;
  toasts = [...toasts, { ...t, id }].slice(-MAX);
  emit();
  return id;
}
/** Remove one toast by the id `toast` returned (no-op if it is already gone). */
export const dismissToast = (id: number) => {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
};
/**
 * A workflow's window opened: its toasts go and no new ones show over it (the window says each step itself). Returns
 * what its closing calls.
 */
export function hushWorkflow(workflowId: string) {
  openWorkflow = workflowId;
  if (toasts.some((t) => t.workflowId === workflowId)) {
    toasts = toasts.filter((t) => t.workflowId !== workflowId);
    emit();
  }
  return () => {
    if (openWorkflow === workflowId) openWorkflow = null;
  };
}
/** Remove every toast (the watcher does this when it goes: its toasts belong to the brand it watched). */
export function clearToasts() {
  if (toasts.length === 0) return;
  toasts = [];
  emit();
}
/** Remove the toasts that carry a button (the page that offered the action is gone, so it would do nothing). */
export function clearActionToasts() {
  if (!toasts.some((t) => t.action)) return;
  toasts = toasts.filter((t) => !t.action);
  emit();
}
/** Press a toast's button (`which`: its second one): dismiss it, then run its callback. */
export function runToastAction(id: number, which: "action" | "also" = "action") {
  const t = toasts.find((x) => x.id === id);
  dismiss(id);
  t?.[which]?.onAction();
}
/** How long a toast stays. */
export const toastMs = (t: Pick<ToastInput, "ms">) => t.ms ?? DISMISS_MS;
/** The toasts now showing. */
export const currentToasts = () => toasts;
const dismiss = (id: number) => {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
};
/**
 * Only paths inside the app: "/" then a letter, digit, "?" or "#" ("//host" and "/\host" leave it: browsers read a
 * backslash as a slash), and no control character anywhere (browsers drop a tab or newline inside a URL, so a tab
 * after the first slash would make "//host").
 */
export const safeHref = (href: string | undefined) => (href && href.length > 0 && (href === "/" || /^\/[A-Za-z0-9?#]/.test(href)) && !/[\u0000-\u001f\u007f]/.test(href) ? href : undefined);

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const snapshot = () => toasts;
// One shared empty list for the server render: a new [] on every call makes React think the store keeps changing.
const NO_TOASTS: readonly Toast[] = [];
const serverSnapshot = () => NO_TOASTS;

/** Stacks toasts bottom-right, above the phone's home bar. Mount once, in the shell. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-[var(--unsaved-bar-h,0px)] right-0 z-[70] flex w-full max-w-sm flex-col gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-lg:pb-[max(4.5rem,env(safe-area-inset-bottom))] pr-[max(1rem,env(safe-area-inset-right))]"
    >
      {list.map((t) => (
        <ToastItem key={t.id} t={t} />
      ))}
    </div>
  );
}

function ToastItem({ t }: { t: Toast }) {
  const [paused, setPaused] = useState(false);
  const ms = toastMs(t);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => dismiss(t.id), ms);
    return () => clearTimeout(timer);
  }, [paused, t.id, ms]);
  const href = safeHref(t.href);
  const body = (
    <>
      <span className="block text-sm font-medium">{t.title}</span>
      {t.detail ? <span className="mt-0.5 block break-words text-xs text-muted-foreground">{t.detail}</span> : null}
    </>
  );
  return (
    <div
      data-toast
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        "pointer-events-auto flex items-start gap-1 rounded-2xl border bg-card p-1 shadow-lg rise-in",
        t.tone === "success" ? "border-success/50" : "border-warning/60",
      )}
    >
      {href ? (
        // A real link, so the unsaved-changes guard (which watches link clicks) covers it.
        <Link
          href={href}
          onClick={() => dismiss(t.id)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1">{body}</span>
          {/* Says that the toast opens something; a toast with a button of its own has that instead. */}
          {t.action ? null : <span className="shrink-0 text-sm font-medium text-primary">Open</span>}
        </Link>
      ) : (
        <div className="min-w-0 flex-1 px-3 py-2">{body}</div>
      )}
      {t.action ? (
        <div className="flex shrink-0 flex-col self-center">
          {(["action", "also"] as const).map((which) => t[which] && (
            <button
              key={which}
              type="button"
              onClick={() => runToastAction(t.id, which)}
              className="rounded-xl px-3 py-2 text-sm font-medium text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t[which].label}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismiss(t.id)}
        className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

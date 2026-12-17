import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";

// Several editors can hold unsaved work at once (a post's caption and its release form), so each registers under its
// own symbol: one clearing can't clear another's warning. Before closing an editor, these ask first: Cancel, choosing
// another document, the workspace back button and browser Back on the workspace, in-app links that leave the page
// (sidebar included), and the business and workspace switchers. They ask with the site's own dialog (UnsavedHost,
// mounted once in the shell), which is why asking takes a continuation: `guardedNavigate(proceed)` runs `proceed` at
// once when nothing is unsaved, or later when the person chooses Discard.
//
// What the browser keeps for itself: toolbar reload, closing the tab, the address bar and Back to another site always
// show the browser's own prompt (beforeunload; custom text is ignored). F5, Ctrl+R, Cmd+R, Ctrl+Shift+R and Ctrl+F5
// pressed inside the page are caught (onReloadKey) and show the bar instead, where the browser lets a page cancel them.
const DISCARD = "You have unsaved changes. Leave without saving?";

/** What an editor tells the bar about itself. `save` resolves false when it failed (the editor shows why). */
export type UnsavedOpts = {
  label?: string;
  save?: () => Promise<boolean | void> | boolean | void;
  discard?: () => void;
  /** false: no bar for it (a form in a dialog: the bar would sit behind it). Closing it and leaving the page still ask. */
  bar?: boolean;
};
export type UnsavedEntry = { owner: symbol; label: string; canSave: boolean; canDiscard: boolean; /** Guarded, but not shown in the bar. */ noBar?: true };
/** `returnFocus`: what had focus when the dialog opened, focused again when it closes (Radix can't: it opened from code). */
type Prompt = { proceed: () => void; stay?: () => void; reload: boolean; returnFocus: Element | null };
export type UnsavedState = {
  /** The dirty editors the bar shows (those the person already agreed to discard are left out). */
  entries: readonly UnsavedEntry[];
  /** The styled "leave without saving?" dialog, while it waits for an answer. */
  prompt: Prompt | null;
  /** A reload key was caught: the bar offers "Discard and reload". */
  reload: boolean;
  /** "Keep editing" hid the bar; a newly dirty editor or a reload key shows it again. */
  dismissed: boolean;
};

const dirty = new Map<symbol, { entry: UnsavedEntry; read: () => UnsavedOpts | undefined }>();
// Owners the person agreed to discard (Discard in the dialog). They stay dirty, so the tab guard holds until they
// unmount (or, if a switch fails, keeps holding), but the bar no longer lists them.
const agreed = new Set<symbol>();
// True while a continuation the person agreed to runs: asking again inside it would ask twice for one choice.
let agreeing = false;
// The mounted UnsavedHost count and its router; without a host (a page outside the shell) asking falls back to window.confirm.
let hosts = 0;
let push: ((href: string) => void) | null = null;

const EMPTY: UnsavedState = { entries: [], prompt: null, reload: false, dismissed: false };
let state: UnsavedState = EMPTY;
const subscribers = new Set<() => void>();
/** The dirty editors the person hasn't agreed to discard: what the bar shows, saves and discards. */
const live = () => [...dirty.values()].filter((d) => !agreed.has(d.entry.owner));
function update(patch: Partial<UnsavedState>) {
  const entries = live().map((d) => d.entry);
  state = { ...state, ...patch, entries };
  if (dirty.size === 0) state = { ...state, reload: false, dismissed: false };
  for (const s of subscribers) s();
}
export const subscribeUnsaved = (fn: () => void) => (subscribers.add(fn), () => void subscribers.delete(fn));
export const getUnsaved = () => state;
const getServerUnsaved = () => EMPTY;

export function setUnsaved(owner: symbol, value: boolean, read: () => UnsavedOpts | undefined = () => undefined) {
  if (value) {
    const o = read();
    const isNew = !dirty.has(owner);
    dirty.set(owner, { entry: { owner, label: o?.label ?? "this editor", canSave: !!o?.save, canDiscard: !!o?.discard, ...(o?.bar === false ? { noBar: true as const } : {}) }, read });
    update(isNew ? { dismissed: false } : {});
  } else if (dirty.delete(owner)) {
    agreed.delete(owner);
    update({});
  }
}

const runAgreed = (fn: () => void) => {
  for (const owner of dirty.keys()) agreed.add(owner);
  agreeing = true;
  try {
    fn();
  } finally {
    agreeing = false;
    update({});
  }
};

/**
 * The action the person agreed to failed (a business switch, sign-out, a new brand): their editors are still open and
 * dirty, so the bar lists them again.
 */
export function withdrawAgreement() {
  if (agreed.size === 0) return;
  agreed.clear();
  update({});
}

const focused = () => (typeof document === "undefined" ? null : document.activeElement);

/**
 * Runs `proceed` when it's fine to close the editors: at once when nothing is unsaved, otherwise after the person
 * chooses Discard in the site's dialog (`stay` runs if they keep editing). Outside the shell it asks with window.confirm.
 */
export function guardedNavigate(proceed: () => void, stay?: () => void) {
  if (dirty.size === 0 || agreeing) return proceed();
  if (hosts === 0) return window.confirm(DISCARD) ? runAgreed(proceed) : stay?.();
  // A second request while the dialog is open replaces the first: the latest click is what the person wants now.
  update({ prompt: { proceed, stay, reload: false, returnFocus: focused() } });
}

/**
 * True when it's fine to close the editor right now. With unsaved work it opens the site's dialog, returns false and
 * runs `proceed` if the person discards (for code that must react at once, such as putting a URL back). Called with no
 * continuation it falls back to window.confirm; every in-app caller passes one (tests/unsaved.test.ts checks).
 */
export function okToDiscard(proceed?: () => void, stay?: () => void): boolean {
  if (dirty.size === 0 || agreeing) return true;
  // No continuation, or no site dialog to show: the caller goes on at once if the person agrees.
  if (!proceed || hosts === 0) return window.confirm(DISCARD);
  guardedNavigate(proceed, stay);
  return false;
}

/** The dialog's answer. Discard runs the waiting continuation (or reloads, after a reload key); Keep editing runs `stay`. */
export function resolvePrompt(choice: "discard" | "stay") {
  const p = state.prompt;
  if (!p) return;
  update({ prompt: null });
  if (choice === "stay") return p.stay?.();
  if (p.reload) return discardAndReload();
  runAgreed(p.proceed);
}

/** "Discard and reload": the tab guard goes first, so the browser doesn't ask a second time. */
export function discardAndReload() {
  releaseUnloadGuard();
  window.location.reload();
}

/** The bar's Keep editing: hides it (and leaves reload mode) until another editor gets dirty or a reload key is pressed. */
export const keepEditing = () => update({ reload: false, dismissed: true });

/** The editor the bar's Save would save: the only one it shows, when it can save. */
const onlySaver = () => {
  const shown = live();
  return shown.length === 1 ? shown[0].read()?.save : undefined;
};

/** The bar's Save, when exactly one dirty editor can save. False when it failed. After a reload key, a good save reloads. */
export async function saveFromBar(): Promise<boolean> {
  const save = onlySaver();
  if (!save) return false;
  const ok = (await save()) !== false;
  if (ok && state.reload) discardAndReload();
  return ok;
}

/** The bar's Discard, when every dirty editor can discard: each puts its own fields back (or closes). */
export function discardFromBar() {
  const all = live();
  if (all.length === 0) return;
  if (!all.every((d) => d.read()?.discard)) return;
  for (const d of all) d.read()?.discard?.();
  update({ reload: false });
}

/** UnsavedHost registers itself, and the router a guarded link click uses after Discard. */
export function attachUnsavedHost(routerPush: (href: string) => void) {
  hosts += 1;
  push = routerPush;
  return () => {
    hosts -= 1;
    if (hosts === 0) push = null;
  };
}

// The tab, link and reload-key guards are shared: one listener of each while anything is dirty, so two dirty editors ask once.
let attached = false;
const warn = (e: BeforeUnloadEvent) => e.preventDefault();
const onLink = (e: MouseEvent) => {
  const a = (e.target as Element | null)?.closest("a[href]");
  // SVG links (no string href), downloads and "#" links don't leave the page.
  if (!(a instanceof HTMLAnchorElement) || a.hasAttribute("download") || a.getAttribute("href") === "#") return;
  if (a.target === "_blank" || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const to = new URL(a.href, window.location.href);
  if (to.origin !== window.location.origin) return; // a full page load: beforeunload asks
  // Same page (a #hash, or another view of the workspace): the page stays mounted, and the workspace asks
  // itself when its view changes, so asking here too would ask twice.
  if (to.pathname === window.location.pathname) return;
  const href = to.pathname + to.search + to.hash;
  // After Discard the same link is clicked again (asking is off while the continuation runs), so a Next.js Link keeps
  // its own replace and scroll. The tab guard is off during that click, in case a plain <a> loads a whole page (the
  // browser asks before unload synchronously, inside the click), and back on right after for an in-app navigation.
  // A link gone from the page by then is followed with a plain push.
  const again = () => {
    if (!a.isConnected) return push ? push(href) : (releaseUnloadGuard(), window.location.assign(href));
    releaseUnloadGuard();
    try {
      a.click();
    } finally {
      restoreUnloadGuard();
    }
  };
  if (!okToDiscard(again)) {
    e.preventDefault();
    e.stopPropagation();
  }
};

/** F5, Ctrl+F5, Shift+F5, Ctrl+R, Cmd+R and Ctrl/Cmd+Shift+R. Alt is left out: AltGr reports as Ctrl+Alt. */
export function isReloadKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">) {
  if (e.altKey) return false;
  return e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r");
}

/**
 * A reload key while something is unsaved: cancel the reload and ask with the bar ("Discard and reload"). Inside a
 * modal dialog (a product form) the bar sits behind the dialog's overlay, so the styled dialog asks instead. Without a
 * host it does nothing and the browser's own prompt asks. Attached (capturing, on window) only while something is dirty.
 */
export function onReloadKey(e: KeyboardEvent) {
  if (dirty.size === 0 || hosts === 0 || !isReloadKey(e)) return;
  e.preventDefault();
  // Radix modals make everything outside them inert by turning pointer events off on <body>.
  // With nothing the bar would show (an editor with a save bar of its own), the dialog asks too.
  if (document.body?.style.pointerEvents === "none" || live().every((d) => d.entry.noBar)) return update({ prompt: { proceed: () => undefined, reload: true, returnFocus: focused() } });
  update({ reload: true, dismissed: false });
}

/** Sign-out and "Discard and reload" only, after the person agreed to discard: drop the tab guard so the browser doesn't ask a second time. */
export function releaseUnloadGuard() {
  window.removeEventListener("beforeunload", warn);
}
/** A sign-out that failed: put the shared guards back (releaseUnloadGuard left `attached` true, so syncGuards alone would do nothing). */
export function restoreUnloadGuard() {
  attached = false;
  syncGuards();
}
function syncGuards() {
  if (dirty.size > 0 === attached) return;
  attached = dirty.size > 0;
  const act = attached ? "addEventListener" : "removeEventListener";
  window[act]("beforeunload", warn);
  document[act]("click", onLink as EventListener, true);
  window[act]("keydown", onReloadKey as EventListener, true);
}

/** The register function behind `useUnsavedGuard` (exported so a test can drive it without React): marks `owner` dirty, attaches the shared guards, returns the cleanup. */
export function registerUnsaved(owner: symbol, read?: () => UnsavedOpts | undefined) {
  setUnsaved(owner, true, read);
  syncGuards();
  return () => {
    setUnsaved(owner, false);
    syncGuards();
  };
}

/** True around editors that are closing (the Overview peek sliding out): their work was already agreed to be discarded. */
export const UnsavedGuardOff = createContext(false);

/**
 * Registers this editor's unsaved state (own owner, cleared on unmount) and guards the tab, in-app links and reload keys.
 * `opts` names the editor and gives the bar its Save and Discard; the latest callbacks are used, so they see current fields.
 */
export function useUnsavedGuard(isDirty: boolean, opts?: UnsavedOpts) {
  const off = useContext(UnsavedGuardOff);
  const latest = useRef(opts);
  latest.current = opts;
  const label = opts?.label;
  const canSave = !!opts?.save;
  const canDiscard = !!opts?.discard;
  useEffect(
    () => (isDirty && !off ? registerUnsaved(Symbol("unsaved"), () => latest.current) : undefined),
    // label, canSave and canDiscard re-register, so the bar's buttons follow them.
    [isDirty, off, label, canSave, canDiscard],
  );
}

/** The bar's and dialog's view of the store. */
export const useUnsavedState = () => useSyncExternalStore(subscribeUnsaved, getUnsaved, getServerUnsaved);

"use client";

import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type RefObject } from "react";
import { peekKey, type View } from "@/lib/workspace-view";
import { useStoredChoice } from "@/components/shell/use-stored-choice";

export const PEEK_WIDTH = 560;
const WIDTH_KEY = "peek.width.v1";
/** The widest the peek gets: the smaller of 1000 px and 75% of the viewport. */
export const peekMax = (viewport: number) => Math.round(Math.min(1000, viewport * 0.75));
/** The saved width, clamped only from below (the window clamps it again); nothing saved: the default. */
const parseWidth = (raw: string | null) => (raw ? clampPeekWidth(Number(raw), Infinity) : PEEK_WIDTH);
/** The peek's width: 400 px up to `peekMax` (the cap wins on a narrow viewport). */
export const clampPeekWidth = (w: number, viewport: number) => Math.round(Math.min(peekMax(viewport), Math.max(400, Number.isFinite(w) ? w : PEEK_WIDTH)));

/**
 * Where focus goes back to after a peek opened from Recent: Recent's own top bar button when it shows, else the More
 * button (data-top-more), which holds Recent below 380 px while the button is hidden (recent-menu.tsx). A hidden button
 * would take no focus and leave it on the page body.
 */
export function recentOpener(): HTMLElement | null {
  const button = document.getElementById("recent-menu");
  const shown = button && (typeof button.checkVisibility === "function" ? button.checkVisibility() : button.getClientRects().length > 0);
  return shown ? button : document.querySelector<HTMLElement>("[data-top-more]");
}

/**
 * The peek's width on wide screens, remembered per browser (read after mount, so the first render matches the server's).
 * `width` is the saved width clamped to the current window (re-clamped when it resizes; the saved one is kept, so a
 * window made wide again gets it back), `max` the real cap. `resize` clamps and saves, unless `save` is false (mid-drag).
 */
export function usePeekWidth() {
  const { value: wanted, set: setWidth, pick } = useStoredChoice(WIDTH_KEY, parseWidth, PEEK_WIDTH);
  const [viewport, setViewport] = useState<number | null>(null);
  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const resize = useCallback((w: number, save = true) => {
    const next = clampPeekWidth(w, window.innerWidth);
    if (save) pick(next);
    else setWidth(next);
  }, [pick, setWidth]);
  return { width: viewport ? clampPeekWidth(wanted, viewport) : wanted, max: viewport ? peekMax(viewport) : 1000, resize };
}

/** What any peek shows: its title and breadcrumb, and a full page when there is one (studio reels). */
export type PeekBase = { title: string; crumb: string; fullPageHref?: string };
/** What the Overview's (and the task and calendar pages') peek shows: the open item, keyed by its View. */
export type PeekItem = PeekBase & { view: View };

// The slide is 200 ms; if transitionend never comes (a tab in the background, a cancelled transition), this clears it.
const EXIT_FALLBACK_MS = 300;

/**
 * The peek for `item` (null when nothing is open). After closing, the last item stays as `shown` until the slide out
 * ends, then unmounts; `live` is false meanwhile, so the caller renders that snapshot without auto-run. Focus moves into
 * the peek's title on open and back to what opened it on close. `keyOf`: for an item that isn't one of the Overview's
 * Views (an ad campaign on Performance), the key that tells one item from another; without it the View's peekKey.
 */
export function usePeek(item: PeekItem | null): { shown: PeekItem | null; live: boolean; ref: RefObject<HTMLElement | null>; onExited: () => void };
export function usePeek<I extends PeekBase>(item: I | null, keyOf: (i: I) => string): { shown: I | null; live: boolean; ref: RefObject<HTMLElement | null>; onExited: () => void };
export function usePeek<I extends PeekBase>(item: I | null, keyOf?: (i: I) => string) {
  const ref = useRef<HTMLElement | null>(null);
  const last = useRef<I | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const live = item !== null;
  if (item) last.current = item;
  const liveNow = useRef(live);
  liveNow.current = live;

  const onExited = useCallback(() => {
    if (liveNow.current || !last.current) return;
    last.current = null;
    rerender();
  }, []);

  // The element that opened the peek and its panel's header, for giving focus back on close.
  const opener = useRef<{ el: HTMLElement; head: string | null } | null>(null);
  const key = item ? (keyOf ? keyOf(item) : peekKey((item as unknown as PeekItem).view)) : null;
  const keyBefore = useRef<string | null>(null);
  useEffect(() => {
    const wasOpen = keyBefore.current !== null;
    keyBefore.current = key;
    if (!key) return;
    const a = document.activeElement;
    // Opening another item from inside the peek keeps the first opener.
    if (a instanceof HTMLElement && a !== document.body && !ref.current?.contains(a)) {
      // From Recent the focused element is a menu item that is about to unmount: the opener is Recent's button, or More.
      const el = a.closest("[data-recent]") ? recentOpener() : a;
      const panel = a.closest<HTMLElement>("[data-panel]")?.dataset.panel;
      opener.current = { el: el ?? a, head: panel ? "panel-head-" + panel : null };
    }
    // The calendar's Preview walks its posts with the peek open beside it: focus stays there.
    if (wasOpen && a?.closest("[data-preview-view]")) return;
    ref.current?.querySelector<HTMLElement>("[data-peek-title]")?.focus({ preventScroll: true });
  }, [key]);

  const wasLive = useRef(live);
  // Layout effect: under reduced motion the snapshot is gone before the next paint.
  useLayoutEffect(() => {
    if (wasLive.current === live) return;
    wasLive.current = live;
    if (live) return;
    // Focus that already moved elsewhere on purpose (a sidebar link) stays there.
    const a = document.activeElement;
    if (!a || a === document.body || ref.current?.contains(a)) {
      const o = opener.current;
      const back = o?.el.isConnected ? o.el : (o?.head ? document.getElementById(o.head) : null) ?? document.getElementById("layout-menu") ?? document.querySelector<HTMLElement>("[id^=panel-head-]");
      back?.focus();
    }
    opener.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onExited();
      return;
    }
    const t = setTimeout(onExited, EXIT_FALLBACK_MS);
    return () => clearTimeout(t);
  }, [live, onExited]);

  return { shown: item ?? last.current, live, ref, onExited };
}

"use client";

import { useEffect, useRef, type RefObject } from "react";

/** How far below the scroller the next page starts loading: about a page of cards ahead. */
const LOOKAHEAD_PX = 600;

type Box = Pick<DOMRect, "top" | "bottom" | "width" | "height">;

/**
 * Whether the sentinel is within `margin` px below the scroller's bottom edge (or inside it). A sentinel with no
 * layout box (a hidden list, where every rect is zeros) is never in view.
 */
export function sentinelInView(sentinel: Box, root: Box, margin: number): boolean {
  if (sentinel.width === 0 && sentinel.height === 0) return false;
  return sentinel.bottom >= root.top && sentinel.top <= root.bottom + margin;
}

/**
 * Load on scroll (plan 2026-12-07-scout-ideas-ux.md, Phase 1): calls `load` when `sentinel` comes within about a page
 * of the bottom of the drawer's scroller (`[data-peek-body]`, as section-strip.tsx), while `on` holds.
 * - One page at a time: nothing more is started until `load`'s promise settles.
 * - The observer fires on crossing only, so after each page the sentinel is checked again from its rect (a short page
 *   or a tall screen leaves it in view): when `load` settles, and whenever `on` turns true (the list going idle again).
 * - No IntersectionObserver (an old browser, a server render): nothing happens; the Load more button remains.
 * `load` is read through a ref (useIdeasPages' loadMore changes with every poll); `on` alone restarts the observer.
 */
export function useLoadOnScroll(sentinel: RefObject<HTMLElement | null>, on: boolean, load: () => unknown): void {
  const loadNow = useRef(load);
  loadNow.current = load;
  const inFlight = useRef(false);
  // The current check while `on` holds; null while off, so a page settling then starts nothing.
  const recheck = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!on || !el || typeof IntersectionObserver === "undefined") return;
    const root = el.closest<HTMLElement>("[data-peek-body]");
    const check = () => {
      if (inFlight.current || recheck.current !== check) return;
      const box: Box = root?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight };
      if (!sentinelInView(el.getBoundingClientRect(), box, LOOKAHEAD_PX)) return;
      inFlight.current = true;
      void Promise.resolve(loadNow.current())
        .catch(() => undefined) // the list shows its own failure (the button's alert)
        .finally(() => {
          inFlight.current = false;
          recheck.current?.();
        });
    };
    recheck.current = check;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && check(), { root, rootMargin: `0px 0px ${LOOKAHEAD_PX}px 0px` });
    io.observe(el);
    check();
    return () => {
      io.disconnect();
      if (recheck.current === check) recheck.current = null;
    };
  }, [sentinel, on]);
}

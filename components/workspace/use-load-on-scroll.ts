"use client";

import { useEffect, useRef, useState } from "react";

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
 * Load on scroll (plan 2026-12-07-scout-ideas-ux.md, Phase 1): calls `load` when the sentinel comes within about a page
 * of the bottom of its scroller (the drawer's `[data-peek-body]`, as section-strip.tsx, else the page's `<main>`: the
 * window itself never scrolls), while `on` holds. Returns the
 * sentinel's callback ref: a sentinel that unmounts and mounts again (the list going empty and back) is followed.
 * - One page at a time: nothing more is started until `load`'s promise settles.
 * - The observer fires on crossing only, so after each page the sentinel is checked again from its rect (a short page
 *   or a tall screen leaves it in view) whenever `on` turns true: a page's load turns the list busy, then idle again
 *   (useIdeasPages' `more`). A check that turned true while a load was still out runs when it settles.
 * - No IntersectionObserver (an old browser, a server render): nothing happens; the Load more button remains.
 * `load` is read through a ref (useIdeasPages' loadMore changes with every poll); `on` and the sentinel restart the observer.
 */
export function useLoadOnScroll(on: boolean, load: () => unknown): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const loadNow = useRef(load);
  loadNow.current = load;
  const inFlight = useRef(false);
  // The current check while `on` holds; null while off, so a page settling then starts nothing.
  const recheck = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!on || !el || typeof IntersectionObserver === "undefined") return;
    const root = el.closest<HTMLElement>("[data-peek-body], main");
    const check = () => {
      if (inFlight.current || recheck.current !== check) return;
      const box: Box = root?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight };
      if (!sentinelInView(el.getBoundingClientRect(), box, LOOKAHEAD_PX)) return;
      inFlight.current = true;
      void Promise.resolve(loadNow.current())
        .catch(() => undefined) // the list shows its own failure (the button's alert)
        .finally(() => {
          inFlight.current = false;
          // Only a newer check (the list went busy and idle again meanwhile) runs now. This one never repeats itself: a
          // load that changed nothing, or failed before the list re-rendered, would otherwise loop without a render.
          if (recheck.current !== check) recheck.current?.();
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
  }, [el, on]);
  return setEl;
}

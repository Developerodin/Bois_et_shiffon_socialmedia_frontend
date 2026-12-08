"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Publishes the drawer's sticky bulk bar height as `--ideas-bar-h` on the drawer's own element (not :root), so Jump to
 * top sits above the bar. Copied from UnsavedHost's `--unsaved-bar-h` (components/shell/unsaved-bar.tsx): measured on
 * every resize (the reason field and the Plan button change it), `0px` while the bar is hidden and on unmount. Inside the
 * drawer only this one applies: the peek already ends above `--unsaved-bar-h` (peek.tsx).
 */
export function useBarHeightVar(host: RefObject<HTMLElement | null>, bar: RefObject<HTMLElement | null>, shown: boolean): void {
  useEffect(() => {
    const root = host.current?.style;
    const el = bar.current;
    if (!root) return;
    if (!shown || !el) return void root.setProperty("--ideas-bar-h", "0px");
    const measure = () => root.setProperty("--ideas-bar-h", `${el.offsetHeight}px`);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.setProperty("--ideas-bar-h", "0px");
    };
  }, [host, bar, shown]);
}

/** Shown once the drawer is scrolled down by more than this many of its own heights. */
const SHOW_AFTER_SCREENS = 1.5;

/**
 * "Top · 40 of 151" (plan 2026-12-07-scout-ideas-ux.md, Phase 1): sticky at the bottom right of the list column, above
 * the bulk bar (`--ideas-bar-h`). Rendered only once the drawer's scroller (`[data-peek-body]`) is scrolled past
 * SHOW_AFTER_SCREENS of its height, read by a rAF-throttled passive scroll listener (section-strip.tsx's pattern). A
 * click scrolls to the top (no smooth scroll under reduced motion), then `onJumped` moves focus.
 */
export function JumpToTop({ label, onJumped }: { label: string; onJumped: () => void }) {
  const anchor = useRef<HTMLDivElement>(null);
  const [far, setFar] = useState(false);

  useEffect(() => {
    const root = anchor.current?.closest<HTMLElement>("[data-peek-body]");
    if (!root) return;
    const update = () => setFar(root.scrollTop > root.clientHeight * SHOW_AFTER_SCREENS);
    let frame = 0;
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), update()));
    };
    update();
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  const jump = () => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    anchor.current?.closest("[data-peek-body]")?.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    onJumped();
  };

  // The sticky row is empty (no height) until the button shows; at the end of the list it is a row of its own, so it
  // never covers the Load more row above it.
  return (
    <div ref={anchor} className="pointer-events-none sticky bottom-[calc(var(--ideas-bar-h,0px)+0.75rem)] z-10 flex justify-end">
      {far && (
        <Button type="button" size="sm" variant="outline" onClick={jump} className="pointer-events-auto bg-card shadow-md tabular-nums">
          <ArrowUp aria-hidden />
          <span className="sr-only">Jump to </span>Top · {label}
        </Button>
      )}
    </div>
  );
}

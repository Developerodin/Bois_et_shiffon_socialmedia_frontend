"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A wide table's sideways scroll box with a cue (Ads review M4, S14, N2): a fade on the right edge while there is
 * more to the right, and `scrolled` (true once moved off the left edge) for a pinned column's shadow. A named
 * keyboard region with a focus ring, since browsers make a scroll box a Tab stop. `surface`: what it sits on, so the
 * fade matches it. `className`: the scroll box's own (height cap, overscroll).
 */
export function ScrollTable({ label, surface = "card", className = "", children }: {
  label: string; surface?: "card" | "background"; className?: string; children: (scrolled: boolean) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ scrolled: false, more: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setEdges({ scrolled: el.scrollLeft > 0, more: el.scrollLeft < el.scrollWidth - el.clientWidth - 1 });
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", read);
      ro.disconnect();
    };
  }, []);
  return (
    // isolate: the fade's z-index (above the sticky header and pinned column) stays inside this box, never over a
    // side panel or drawer.
    <div className="relative isolate">
      <div
        ref={ref}
        role="region"
        aria-label={label}
        tabIndex={0}
        className={`overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${className}`}
      >
        {children(edges.scrolled)}
      </div>
      {edges.more ? (
        <div aria-hidden="true" className={`pointer-events-none absolute inset-y-0 right-0 z-40 w-8 bg-gradient-to-l ${surface === "card" ? "from-card" : "from-background"} to-transparent`} />
      ) : null}
    </div>
  );
}

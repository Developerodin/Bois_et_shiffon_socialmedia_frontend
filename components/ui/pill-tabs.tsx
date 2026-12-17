"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useIndicator } from "@/components/ui/use-indicator";
import { cn } from "@/lib/utils";

/** How far in from a strip's edge the chosen tab is brought, and how wide the edge fade is. */
const EDGE = 24;

export type PillTab<K extends string> = { key: K; label: ReactNode };

/**
 * The app's one pill-tab strip (Settings, Performance, CRM): `role="tablist"`, ids `${idPrefix}-tab-<key>` with
 * `aria-controls` `${idPrefix}-panel-<key>` (the page renders that panel), roving `tabIndex`, Arrow keys / Home / End.
 * A click or a key calls `onPick(key)`; a key also focuses that tab once `current` equals it, so a page that holds the
 * switch back (Settings' unsaved guard) keeps focus where it was. On a narrow screen the strip scrolls sideways: the
 * chosen tab is brought into view by setting the strip's own `scrollLeft` (never `scrollIntoView`, which also scrolls
 * the page), and an edge fades only on a side that has more tabs past it (two 1 px sentinels, one IntersectionObserver). No
 * scrollbar: Windows draws a full bar under the pill even for a sub-pixel overflow; touch, trackpad, wheel and the
 * Arrow keys still scroll it, and the fade shows when tabs are past an edge. The white pill glides to the chosen tab (useIndicator);
 * until it is placed (the server's HTML) the chosen tab draws it itself.
 */
export function PillTabs<K extends string>({ tabs, current, onPick, idPrefix, label, size = "default" }: {
  tabs: readonly PillTab<K>[];
  current: K;
  onPick: (key: K) => void;
  /** `settings` gives `settings-tab-<key>` and `settings-panel-<key>`. */
  idPrefix: string;
  /** The tablist's accessible name. */
  label: string;
  /** "sm": for a narrow panel's own tabs. */
  size?: "default" | "sm";
}) {
  const { ref: stripRef, style: pill } = useIndicator<HTMLDivElement>(current, "box");
  const pillPlaced = pill.opacity === 1;
  const startRef = useRef<HTMLSpanElement>(null);
  const endRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Partial<Record<K, HTMLButtonElement | null>>>({});
  const focusNext = useRef<K | null>(null);
  const [fade, setFade] = useState({ start: false, end: false });

  // A key picked a tab: focus it once it really shows (Settings may keep the current one while unsaved work asks).
  // The tab changing some other way (a click, a link) drops a pick still waiting, so focus never jumps later.
  useEffect(() => {
    const picked = focusNext.current;
    focusNext.current = null;
    if (picked === current) tabRefs.current[current]?.focus();
  }, [current]);

  // Bring the chosen tab fully inside the strip, clear of the fade. The strip is `relative`, so offsetLeft is measured
  // from its own padding edge and doesn't move as it scrolls.
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const tab = tabRefs.current[current];
    if (!strip || !tab || strip.scrollWidth <= strip.clientWidth) return;
    const left = tab.offsetLeft - EDGE;
    const right = tab.offsetLeft + tab.offsetWidth + EDGE - strip.clientWidth;
    if (strip.scrollLeft > left) strip.scrollLeft = Math.max(0, left);
    else if (strip.scrollLeft < right) strip.scrollLeft = right;
  }, [current]);

  // Fade an edge only while a sentinel there is out of view. State changes only when a side's boolean does.
  useEffect(() => {
    const strip = stripRef.current;
    const start = startRef.current;
    const end = endRef.current;
    if (!strip || !start || !end || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const side = e.target === start ? "start" : "end";
          const hidden = !e.isIntersecting;
          setFade((f) => (f[side] === hidden ? f : { ...f, [side]: hidden }));
        }
      },
      { root: strip },
    );
    io.observe(start);
    io.observe(end);
    return () => io.disconnect();
  }, []);

  function onKey(e: React.KeyboardEvent, index: number) {
    const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    let next = index + delta;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else if (!delta) return;
    e.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    focusNext.current = tab.key;
    onPick(tab.key);
  }

  const mask =
    fade.start || fade.end
      ? `linear-gradient(to right, ${fade.start ? "transparent" : "black"}, black ${EDGE}px, black calc(100% - ${EDGE}px), ${fade.end ? "transparent" : "black"})`
      : undefined;

  return (
    <div
      ref={stripRef}
      role="tablist"
      aria-label={label}
      data-fade-start={fade.start || undefined}
      data-fade-end={fade.end || undefined}
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      className="relative flex max-w-full gap-1 self-start overflow-x-auto rounded-control bg-background p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <span aria-hidden="true" className="slide-indicator pointer-events-none absolute left-0 top-0 rounded-inset bg-card ring-1 ring-inset ring-border [--slide-width:250ms]" style={pill} />
      {/* Sentinels: 1 px wide, their negative margin cancels the 4 px gap, so the tabs sit exactly as without them. */}
      <span ref={startRef} aria-hidden="true" data-edge="start" className="-mr-[5px] w-px shrink-0" />
      {tabs.map((t, i) => {
        const selected = t.key === current;
        return (
          <button
            key={t.key}
            ref={(el) => {
              tabRefs.current[t.key] = el;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${t.key}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${t.key}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onPick(t.key)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "relative shrink-0 rounded-inset font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:min-h-11",
              size === "sm" ? "px-2 py-1.5 text-xs" : "px-4 py-1.5 text-sm",
              selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              selected && !pillPlaced && "bg-card ring-1 ring-inset ring-border",
            )}
          >
            {t.label}
          </button>
        );
      })}
      <span ref={endRef} aria-hidden="true" data-edge="end" className="-ml-[5px] w-px shrink-0" />
    </div>
  );
}

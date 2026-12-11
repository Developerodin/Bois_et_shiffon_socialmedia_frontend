"use client";

import { useLayoutEffect, useRef } from "react";

// GSAP's core alone (no CSS plugin), in its own chunk: asked for when a report's code loads, so it is normally here
// before the report's numbers are. A number that arrives first, or a failed download, simply shows without a roll.
let gsap: typeof import("gsap/gsap-core").gsap | undefined;
if (typeof window !== "undefined") void import("gsap/gsap-core").then((m) => { gsap = m.gsap; }, () => {});

/**
 * A figure that rolls up from 0 when it first shows, and from the old value when it changes. The real text is always
 * in the page (server, screen readers, layout); the roll is a copy drawn over it while the real one is see-through,
 * so stopping at any moment leaves the right number. A whole `value` stays whole on the way.
 */
export function RollingNumber({ value, format }: { value: number; format: (v: number) => string }) {
  const real = useRef<HTMLSpanElement>(null);
  const copy = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  // Callers pass a new function each render: kept aside, so that only a new value starts a roll.
  const write = useRef(format);
  useLayoutEffect(() => {
    write.current = format;
  });

  useLayoutEffect(() => {
    const [text, over] = [real.current!, copy.current!];
    if (!gsap || value === 0 || value === shown.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      shown.current = value;
      return;
    }
    const roll = { v: shown.current };
    const draw = () => {
      shown.current = Number.isInteger(value) ? Math.round(roll.v) : roll.v;
      over.textContent = write.current(shown.current);
    };
    const settle = () => {
      over.textContent = "";
      text.style.opacity = "";
    };
    text.style.opacity = "0";
    draw();
    const tween = gsap.to(roll, { v: value, duration: 0.8, ease: "power2.out", onUpdate: draw, onComplete: settle });
    return () => {
      tween.kill();
      settle();
    };
  }, [value]);

  return (
    <span className="relative block">
      <span ref={real} className="print:opacity-100!">{format(value)}</span>
      <span ref={copy} aria-hidden="true" className="absolute inset-0 select-none print:hidden" />
    </span>
  );
}

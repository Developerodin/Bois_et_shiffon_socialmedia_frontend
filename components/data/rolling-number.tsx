"use client";

import { useLayoutEffect, useRef } from "react";
import { PART } from "@/components/data/entrance";
import { cn } from "@/lib/utils";

// GSAP's core alone (no CSS plugin), in its own chunk: asked for when a report's code loads, so it is normally here
// before the report's numbers are. A number that arrives first, or a failed download, simply shows without a roll.
let gsap: typeof import("gsap/gsap-core").gsap | undefined;
if (typeof window !== "undefined") void import("gsap/gsap-core").then((m) => { gsap = m.gsap; }, () => {});

/** The first number in a text, with its separators ("1,234" in "€1,234 in all"). */
const NUMBER = /\d(?:[\d.,'’\s]*\d)?/;

/**
 * The number in a written figure and how to write another one the same way: its own separators and decimals, so every
 * format (money, a percent, "1.2M") rolls without being told which it is. Null when there is no number ("—").
 * Ceiling: three digits after the last point or comma read as thousands, so a figure with three decimals would roll
 * a thousand times too high; none is written so.
 */
export function figureIn(text: string): { value: number; write: (v: number) => string } | null {
  const run = NUMBER.exec(text)?.[0];
  if (!run) return null;
  const tail = /[.,](\d+)$/.exec(run)?.[1].length ?? 0;
  const decimals = tail === 3 ? 0 : tail;
  const write = (v: number) => {
    const digits = [...String(Math.round(v * 10 ** decimals)).padStart(decimals + 1, "0")];
    let out = "";
    for (let i = run.length - 1; i >= 0 && digits.length; i--) out = (/\d/.test(run[i]) ? digits.pop()! : run[i]) + out;
    return text.replace(NUMBER, () => digits.join("") + out);
  };
  return { value: Number(run.replace(/\D/g, "")) / 10 ** decimals, write };
}

/**
 * A written figure that rolls up from 0 when its card or chart comes into view (entrance.tsx), and from the old value
 * when it changes after that. Outside an Entrance it is plain text. The real text is always in the page (server, screen
 * readers, layout); the roll is a copy drawn over it while the real one is see-through, so stopping at any moment
 * leaves the right number.
 */
export function RollingNumber({ text, className = "inline-block" }: { text: string; className?: string }) {
  const real = useRef<HTMLSpanElement>(null);
  const copy = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const entered = useRef(false);

  useLayoutEffect(() => {
    const [under, over] = [real.current!, copy.current!];
    const figure = figureIn(text);
    let stop = () => {};
    const roll = (delay: number) => {
      entered.current = true;
      const to = figure?.value ?? 0;
      if (!gsap || !figure || to === shown.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        shown.current = to;
        return;
      }
      const at = { v: shown.current };
      const draw = () => {
        shown.current = at.v;
        over.textContent = figure.write(at.v);
      };
      const settle = () => {
        over.textContent = "";
        under.style.opacity = "";
      };
      under.style.opacity = "0";
      draw();
      // Slow off the mark: a roll that starts at full speed is nearly over before anyone looks at it.
      const tween = gsap.to(at, { v: to, duration: 1.4, delay, ease: "power2.inOut", onUpdate: draw, onComplete: settle });
      stop = () => {
        tween.kill();
        settle();
      };
    };
    if (entered.current) {
      roll(0);
      return () => stop();
    }
    const part = under.closest(PART);
    const onEnter = (e: Event) => roll((e as CustomEvent<number>).detail);
    part?.addEventListener("enter", onEnter, { once: true });
    return () => {
      part?.removeEventListener("enter", onEnter);
      stop();
    };
  }, [text]);

  return (
    <span className={cn("relative", className)}>
      <span ref={real} className="print:opacity-100!">{text}</span>
      <span ref={copy} aria-hidden="true" className="absolute inset-0 select-none print:hidden" />
    </span>
  );
}

"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** What arrives on its own in an Entrance: a card, or a chart (with the figures beside it). */
export const PART = "[data-card], [data-draw]";

let gsap: typeof import("gsap/gsap-core").gsap | undefined;
/**
 * GSAP's core alone (no CSS plugin), in its own chunk: asked for when an Entrance shows, so it is normally here before
 * the report's numbers are, and pages without one never load it. A number that arrives first, or a failed download,
 * simply shows without a roll.
 */
export const loadRoll = () => void import("gsap/gsap-core").then((m) => { gsap = m.gsap; }, () => {});

/** The first number in a text, with its separators ("1,234" in "€1,234 in all"). */
const NUMBER = /\d(?:[\d.,'’\s]*\d)?/;

/**
 * The number in a written figure and how to write another one the same way: its own separators and decimals, so every
 * format (money, a percent, "1.2M") rolls without being told which it is. `write` keeps the text's own sign. Null when there is no number ("—").
 * Ceiling: three digits after the last point or comma read as thousands, so a figure with three decimals would roll
 * a thousand times too high; none is written so.
 */
export function figureIn(text: string): { value: number; write: (v: number) => string } | null {
  const found = NUMBER.exec(text);
  if (!found) return null;
  const run = found[0];
  const sign = /[-−]/.test(text.slice(0, found.index)) ? -1 : 1;
  const tail = /[.,](\d+)$/.exec(run)?.[1].length ?? 0;
  const decimals = tail === 3 ? 0 : tail;
  const write = (v: number) => {
    const digits = [...String(Math.round(Math.abs(v) * 10 ** decimals)).padStart(decimals + 1, "0")];
    let out = "";
    for (let i = run.length - 1; i >= 0 && digits.length; i--) out = (/\d/.test(run[i]) ? digits.pop()! : run[i]) + out;
    return text.replace(NUMBER, () => digits.join("") + out);
  };
  return { value: (sign * Number(run.replace(/\D/g, ""))) / 10 ** decimals, write };
}

/**
 * A written figure that rolls up from 0 when its card or chart comes into view (entrance.tsx), and from the old value
 * when it changes after that (but not from a loss to a gain: the sign is the text's). Outside an Entrance it is plain text. The real text is always in the page (server, screen
 * readers, layout); the roll is a copy drawn over it while the real one is see-through, so stopping at any moment
 * leaves the right number.
 */
export function RollingNumber({ text, className = "inline-block" }: { text: string; className?: string }) {
  const real = useRef<HTMLSpanElement>(null);
  const copy = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const entered = useRef(false);
  const last = useRef<string | null>(null);

  useLayoutEffect(() => {
    const [under, over] = [real.current!, copy.current!];
    const figure = figureIn(text);
    const part = under.closest(PART);
    // One text node for every frame: replacing it would have the Entrance look the report over each time.
    const ink = (over.firstChild as Text | null) ?? over.appendChild(document.createTextNode(""));
    // It came after its card had arrived, or the card was jumped past: a new value still rolls from the one shown.
    if (!entered.current && last.current !== null && last.current !== text && part?.closest("[data-entrance]") && part.getAttribute("data-enter") !== "wait") {
      entered.current = true;
      shown.current = figureIn(last.current)?.value ?? 0;
    }
    last.current = text;
    let stop = () => {};
    const roll = (delay: number) => {
      entered.current = true;
      const to = figure?.value ?? 0;
      if (!gsap || !figure || to === shown.current || to * shown.current < 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        shown.current = to;
        return;
      }
      const at = { v: shown.current };
      const draw = () => {
        shown.current = at.v;
        ink.nodeValue = figure.write(at.v);
      };
      const settle = () => {
        ink.nodeValue = "";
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

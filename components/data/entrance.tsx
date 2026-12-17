"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { loadRoll, PART } from "@/components/data/rolling-number";

/** Between two parts that come into view together, and how many of them still wait for the one before. */
const STEP_MS = 70;
const MOST = 7;

/** The box an element scrolls in: the page's main column, or a side panel's body. */
function scroller(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

/**
 * The calm arrival of a report (the Growth reports page, a page's history, Analytics). Each `data-card` inside slides up
 * and fades in, and the `data-mark`s of each `data-draw` draw, once, when it is scrolled to: at once for what is on
 * screen when the report shows, and again only when it is shown again (another tab, coming back), as its parts are then
 * new. The look is in globals.css ("Report arrival"); a part also gets an "enter" event, which its RollingNumbers wait for.
 *
 * Plain IntersectionObserver and CSS, as GSAP's ScrollTrigger would add 18 KB (gzip) for the same thing. Nothing is
 * hidden until this code runs, a part is hidden only until it is reached or passed, and no style is left on it afterwards.
 */
export function Entrance(props: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current!;
    if (typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    loadRoll();
    const seen = new WeakSet<Element>();
    const observers = new Map<Element | null, IntersectionObserver[]>();

    const enter = (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => {
      const reached = entries.filter((e) => e.isIntersecting && (e.target as HTMLElement).dataset.enter === "wait");
      const top = (observer.root as Element | null)?.getBoundingClientRect().top ?? 0;
      const now: HTMLElement[] = [];
      for (const e of reached) {
        const el = e.target as HTMLElement;
        for (const o of observers.get(observer.root as Element | null)!) o.unobserve(el);
        // Passed without being seen (a jump down the page): simply there.
        if (e.boundingClientRect.bottom <= top) delete el.dataset.enter;
        else now.push(el);
      }
      const cards = now.filter((el) => el.matches("[data-card]"));
      for (const el of now) {
        const card = cards.indexOf(el.closest<HTMLElement>("[data-card]")!);
        // A chart follows its card, and small charts in a row follow each other.
        const at = Math.max(0, card) + (cards.includes(el) ? 0 : now.filter((x) => x.parentElement === el.parentElement).indexOf(el));
        const delay = Math.min(at, MOST) * STEP_MS;
        el.style.setProperty("--enter-delay", `${delay}ms`);
        el.dataset.enter = "in";
        el.dispatchEvent(new CustomEvent("enter", { detail: delay / 1000 }));
        // Also when they are cut short (printing, the part is gone): a transform left behind would break what is fixed inside.
        void Promise.allSettled(el.getAnimations({ subtree: el.matches("[data-draw]") }).map((a) => a.finished)).then(() => {
          delete el.dataset.enter;
          el.style.removeProperty("--enter-delay");
        });
      }
    };

    const arm = () => {
      for (const el of root.querySelectorAll<HTMLElement>(PART)) {
        // A skeleton's cards (LoadingArea) stay where they are: only the data arrives.
        if (seen.has(el) || el.closest('[role="status"][aria-busy="true"]')) continue;
        seen.add(el);
        el.dataset.enter = "wait";
        const box = scroller(el);
        if (!observers.has(box)) {
          observers.set(box, [
            // A tenth of the way up the screen, and everything above it.
            new IntersectionObserver(enter, { root: box, rootMargin: "100000px 0px -10% 0px" }),
            // A part too short to get that far at the page's end: once it is all in view.
            new IntersectionObserver(enter, { root: box, threshold: 0.99 }),
          ]);
        }
        for (const o of observers.get(box)!) o.observe(el);
      }
    };
    arm();
    // Numbers arrive after the page; a reload or a new range keeps its parts, so it never starts them again.
    const added = new MutationObserver(arm);
    added.observe(root, { childList: true, subtree: true });
    return () => {
      added.disconnect();
      for (const o of [...observers.values()].flat()) o.disconnect();
    };
  }, []);
  return <div ref={ref} data-entrance="" {...props} />;
}

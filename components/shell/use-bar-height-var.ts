"use client";

import { useEffect, type RefObject } from "react";

/**
 * Publishes a bottom bar's height as the CSS variable `name`, so what floats above the bar ends above it: measured on
 * every resize (`ResizeObserver`, `offsetHeight`: the bar's height changes with its contents), `0px` while the bar is
 * hidden and on unmount. Set on `target`'s element, or on `:root` without one.
 * Used by UnsavedHost (`--unsaved-bar-h` on :root) and Scout's drawer list (`--ideas-bar-h` on the list's root).
 */
export function useBarHeightVar(name: string, bar: RefObject<HTMLElement | null>, shown: boolean, target?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = (target ? target.current : document.documentElement)?.style;
    const el = bar.current;
    if (!root) return;
    if (!shown || !el) return void root.setProperty(name, "0px");
    const measure = () => root.setProperty(name, `${el.offsetHeight}px`);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.setProperty(name, "0px");
    };
  }, [name, bar, shown, target]);
}

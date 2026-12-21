import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";
import { menuOrigin } from "@/lib/menu-motion";
import { popoverPlacement } from "@/lib/platform-filter";

/**
 * Where a box in the body sits while `open` (popoverPlacement): by its control, lined up with its right edge, and moved
 * with it on any scroll or resize. null until the first time it is placed.
 */
export function useMenuPlace(open: boolean, control: RefObject<HTMLElement | null>, width?: number): CSSProperties | null {
  // Placed before paint and again on any scroll (capture: the panel's own scroller too) or resize.
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = control.current?.getBoundingClientRect();
      if (!r) return;
      const at = popoverPlacement(r, window.innerWidth, window.innerHeight, width);
      setPlace({ ...at, transformOrigin: menuOrigin(at, r.right) });
    };
    // Scroll and resize fire many times a frame: place once per frame.
    let frame = 0;
    const update = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), place()));
    };
    place();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, control, width]);
  return place;
}

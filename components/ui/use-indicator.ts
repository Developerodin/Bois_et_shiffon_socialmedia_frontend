"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * A highlight that slides to the current item (`[aria-current]`, the selected tab, or the checked radio or radio's label
 * inside the container) instead of jumping: the tab underline, the filter pill, the pill tabs (PillTabs), SegmentedRadios. Placed without animation the first time, then it moves with the
 * .slide-indicator transition (globals.css; off under prefers-reduced-motion). Re-measured when the shown item
 * changes and when the container or an item resizes (items move when a row wraps or the font arrives). While there is
 * nothing to sit on (no current item, or the group is in something hidden) it is off, and the next placement is a first one.
 * `shape`: "underline" = a 2 px bar under the item; "box" = the item's whole box.
 *
 * The next page can take a second to arrive, and until then a click looked like it did nothing. `pick(key)` is the
 * item's onClick: the item it's given is shown as current at once (`shown`), until the page's own `current` arrives.
 */
export function useIndicator<T extends HTMLElement>(current: string, shape: "underline" | "box") {
  const ref = useRef<T>(null);
  const [style, setStyle] = useState<React.CSSProperties>({ opacity: 0 });
  const placed = useRef(false);
  const [picked, setPicked] = useState<string | null>(null);
  // A pick lasts until the page's own value changes (the page arrived, or back/forward moved it).
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setPicked(null);
  }
  const shown = picked ?? current;
  // Measured again also when the page draws the container anew (the same switch in another layout) or adds an item.
  const [drawn, setDrawn] = useState<T | null>(null);
  const [items, setItems] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- every render: a ref's new element announces itself no other way
  useLayoutEffect(() => {
    setDrawn(ref.current);
    setItems(ref.current?.childElementCount ?? 0);
  });

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const place = () => {
      // A container already replaced by a new one: its last resize (to nothing) says nothing about that one.
      if (!box.isConnected) return;
      const hit = box.querySelector<HTMLElement>('[aria-current], [aria-selected="true"], [aria-checked="true"], input:checked');
      const on = hit instanceof HTMLInputElement ? hit.closest("label") : hit;
      if (!on?.offsetWidth) {
        placed.current = false;
        return setStyle({ opacity: 0, transition: "none" });
      }
      const y = shape === "underline" ? on.offsetTop + on.offsetHeight - 2 : on.offsetTop;
      setStyle({
        opacity: 1,
        width: on.offsetWidth,
        height: shape === "underline" ? 2 : on.offsetHeight,
        transform: `translate(${on.offsetLeft}px, ${y}px)`,
        transition: placed.current ? undefined : "none",
      });
      placed.current = true;
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(place);
    watch.observe(box);
    box.querySelectorAll("a, button, label").forEach((item) => watch.observe(item));
    return () => watch.disconnect();
  }, [shown, shape, drawn, items]);

  // Opening in a new tab (modifier keys, middle click) leaves this page as it is.
  const pick = (key: string) => (e: React.MouseEvent) => {
    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) setPicked(key);
  };

  return { ref, style, shown, pick };
}

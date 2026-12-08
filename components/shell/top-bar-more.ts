"use client";

import { useSyncExternalStore, type ReactNode } from "react";

/**
 * One extra entry a page puts in the top bar's More menu (the Overview's Recent, below 380 px: recent-menu.tsx). The top
 * bar and the page are separate trees (layout and page), so this small store carries it, as the top bar slot carries
 * Recent's own button. One page at a time sets it, and clears it on unmount.
 */
let item: ReactNode = null;
const listeners = new Set<() => void>();

export function setTopBarMoreItem(next: ReactNode) {
  item = next;
  for (const l of listeners) l();
}

export function useTopBarMoreItem(): ReactNode {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => item,
    () => null,
  );
}

/**
 * The page's entry picked something that takes focus itself (Recent opens a peek and focuses its title): More must not
 * hand focus back to its button as it closes. Set on select, read once by More's close.
 */
let picked = false;
export const pickedFromMore = () => {
  picked = true;
};
export function takePickedFromMore() {
  const was = picked;
  picked = false;
  return was;
}

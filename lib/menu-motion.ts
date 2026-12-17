import { useEffect, useState } from "react";

/** Something on the page has focus. A surface that closes with motion leaves late: it must not take focus back then. */
export const focusTaken = () => !!document.activeElement && document.activeElement !== document.body;

/**
 * A hand-made menu's state (Radix does this by itself): "closing" keeps it in the page for the 100 ms `.menu-motion`
 * takes to fade, then it is "closed". Closed from the keyboard, set "closed" straight away.
 */
export function useMenuState() {
  const [state, setState] = useState<"open" | "closing" | "closed">("closed");
  useEffect(() => {
    if (state !== "closing") return;
    const t = setTimeout(() => setState("closed"), 100);
    return () => clearTimeout(t);
  }, [state]);
  return [state, setState] as const;
}

/**
 * The transform-origin of a box placed below its control (`top` set) or above it (`bottom` set): the edge touching the
 * control, at `x`, the control's own edge the box lines up with. A box moved sideways to fit still grows from there.
 */
export const menuOrigin = (box: { left: number; width: number; top?: number }, x: number) => `${Math.min(Math.max(x - box.left, 0), box.width)}px ${box.top === undefined ? "bottom" : "top"}`;

"use client";

import type { ReactNode } from "react";
import { useHydrated } from "@/lib/media-query";

/**
 * The fallback (a plain button that looks like the trigger) on the server and while hydrating, the children (the Radix
 * root) once mounted, so the server never renders Radix's useId ids that the client may number differently (useHydrated).
 * A gated menu can't open in the instant before hydration ends.
 */
export function UntilHydrated({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return useHydrated() ? children : fallback;
}

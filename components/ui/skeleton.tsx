"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Starts the bar's shimmer at the page's own zero, so bars mounted at any moment, and the next skeleton's, are in step. */
const inStep = (el: HTMLElement | null) => el?.getAnimations?.().forEach((a) => (a.startTime = 0));

/**
 * The app's one loading bar: grey, with a light band that crosses the whole window as one sweep (.skeleton-shimmer). Size
 * and round it with `className`. With `children`: those words drawn as bars, for a text whose wrapping has to hold its place.
 */
export function Bar({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <span
      ref={inStep}
      aria-hidden="true"
      className={cn("skeleton-shimmer rounded-badge", children ? "select-none box-decoration-clone text-transparent" : "block h-3 max-w-full shrink-0", className)}
    >
      {children}
    </span>
  );
}

/** A loading area: one status that says only `label`; what is drawn in it is hidden from screen readers. */
export function LoadingArea({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <div aria-hidden="true" className={className}>{children}</div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/**
 * The class that reveals data where its skeleton was (opacity only), for a component that stays mounted from loading to
 * ready. Data there from the start (a cache) gets none, so it shows at once.
 */
export function useReveal(loading: boolean): string | undefined {
  const [waited] = useState(loading);
  return waited && !loading ? "skeleton-reveal" : undefined;
}

/** The same as a wrapper: keep it at the same place around the skeleton and then the data. From a cache: no wrapper. */
export function Reveal({ loading, children }: { loading: boolean; children: ReactNode }) {
  const [waited] = useState(loading);
  return waited ? <div className={loading ? undefined : "skeleton-reveal"}>{children}</div> : children;
}

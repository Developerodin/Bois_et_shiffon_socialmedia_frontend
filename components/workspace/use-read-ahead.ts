"use client";

import { useEffect, useRef, type FocusEvent, type PointerEvent } from "react";
import { usePathname } from "next/navigation";
import { PAGE_READS } from "@/components/workspace/page-reads";
import { isOffline } from "@/lib/net";

/** How long the mouse rests on a link, or the keyboard's focus stays on it, before its page's reads start. */
const REST_MS = 100;

const savesData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/**
 * Props for a link that start its page's first reads (PAGE_READS) while the mouse rests on it or the keyboard is on it,
 * so they are ready or on their way at the press. Once per link per page view; none for the page already open or a path
 * PAGE_READS doesn't list. `base`: the brand's API path, null with no brand.
 */
export function useReadAhead(base: string | null, perms: readonly string[], features: readonly string[] = []) {
  const pathname = usePathname();
  const timer = useRef<number | undefined>(undefined);
  const started = useRef(new Set<string>());
  useEffect(() => {
    started.current.clear();
    return () => window.clearTimeout(timer.current);
  }, [pathname, base]);
  const stop = () => window.clearTimeout(timer.current);
  return (href: string) => {
    const reads = PAGE_READS[href];
    if (!reads || !base || href === pathname) return {};
    const rest = () => {
      stop();
      timer.current = window.setTimeout(() => {
        if (started.current.has(href) || isOffline() || savesData()) return;
        started.current.add(href);
        reads(base, (p) => perms.includes(p), features);
      }, REST_MS);
    };
    return {
      onPointerEnter: (e: PointerEvent) => e.pointerType === "mouse" && rest(),
      onPointerLeave: stop,
      // Not a mouse click's focus.
      onFocus: (e: FocusEvent) => e.target.matches(":focus-visible") && rest(),
      onBlur: stop,
    };
  };
}

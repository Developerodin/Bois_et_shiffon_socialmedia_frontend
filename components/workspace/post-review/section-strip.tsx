"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ReviewSection = { id: string; label: string };

/**
 * The drawer's section strip, in its sticky header: one button per section that scrolls the drawer to it. Buttons, not
 * #hash links: the URL carries the drawer's own state (?post=). The active one follows the scroll through one
 * IntersectionObserver on the peek's scroller (the topmost section in view). `sections`: only those on this post.
 */
export function SectionStrip({ sections, refresh = "" }: { sections: readonly ReviewSection[]; /** Changes when sections render later (the post view arrived), so they are observed too. */ refresh?: string }) {
  const [active, setActive] = useState<string | null>(sections[0]?.id ?? null);
  const key = sections.map((s) => s.id).join(" ");
  const visible = useRef(new Set<string>());
  useEffect(() => {
    const targets = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => e !== null);
    const root = targets[0]?.closest<HTMLElement>("[data-peek-body]") ?? null;
    if (!targets.length || typeof IntersectionObserver === "undefined") return;
    const seen = visible.current;
    seen.clear();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) seen.add(e.target.id);
          else seen.delete(e.target.id);
        }
        const first = sections.find((s) => seen.has(s.id));
        if (first) setActive(first.id);
      },
      // The top band of the scroller: a heading counts once it reaches the upper part, under the sticky header.
      { root, rootMargin: "0px 0px -60% 0px" },
    );
    for (const t of targets) io.observe(t);
    return () => io.disconnect();
    // `key` stands for the list: a new array with the same sections mustn't re-observe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refresh]);

  const go = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    setActive(id);
  };

  if (sections.length < 2) return null;
  return (
    <nav aria-label="Sections" className="-mx-1 w-full overflow-x-auto">
      <ul className="flex gap-1">
        {sections.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => go(s.id)}
              aria-current={active === s.id ? "true" : undefined}
              className={cn(
                "h-11 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active === s.id && "bg-muted text-foreground",
              )}
            >
              {s.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { goToSection } from "@/components/workspace/post-review/checks-section";

export type ReviewSection = { id: string; label: string };

/**
 * The drawer's section strip, in its sticky header: one button per section that scrolls the drawer to it and moves
 * keyboard focus to the section's heading (goToSection), so the next Tab goes into that section. Buttons, not
 * #hash links: the URL carries the drawer's own state (?post=). The active one follows the scroll through one
 * IntersectionObserver on the peek's scroller (the topmost section in view). `sections`: only those on this post.
 * Never scrolls sideways: the buttons wrap onto another row when they don't fit, tighter and smaller on phones (still 44px
 * tall on touch screens).
 */
export function SectionStrip({ sections, refresh = "" }: { sections: readonly ReviewSection[]; /** Changes when sections render later (the post view arrived), so they are observed too. */ refresh?: string }) {
  const [active, setActive] = useState<string | null>(sections[0]?.id ?? null);
  const key = sections.map((s) => s.id).join(" ");
  const visible = useRef(new Set<string>());
  // While a click's scroll runs, the clicked section stays current: the headings it passes would otherwise take over,
  // and a last section too short to reach the top band would never become current at all.
  const lockedUntil = useRef(0);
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
        if (first && Date.now() >= lockedUntil.current) setActive(first.id);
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
    // Held until the scroll ends (scrollend), or 1.5 s where scrollend isn't fired or nothing scrolls.
    lockedUntil.current = Date.now() + 1500;
    const root = el.closest<HTMLElement>("[data-peek-body]");
    root?.addEventListener("scrollend", () => (lockedUntil.current = Date.now() + 100), { once: true });
    goToSection(id, null);
    setActive(id);
  };

  if (sections.length < 2) return null;
  return (
    <nav aria-label="Sections" className="-mx-1 w-full">
      <ul className="flex flex-wrap gap-1 max-sm:gap-0">
        {sections.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => go(s.id)}
              aria-current={active === s.id ? "true" : undefined}
              className={cn(
                "h-11 whitespace-nowrap rounded-md px-2.5 text-xs font-medium max-sm:h-9 max-sm:px-1.5 max-sm:text-[11px] max-sm:pointer-coarse:h-11 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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

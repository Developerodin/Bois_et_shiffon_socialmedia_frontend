"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { DIGEST_CARD } from "@/components/digest/digest-skeleton";
import { cn } from "@/lib/utils";

/** An older week: closed, with one line about it, until its button opens it. */
export function OlderWeek({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <article className={DIGEST_CARD}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-4 rounded-card px-4 py-3.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @min-[40rem]/digest:px-5">
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-0.5">
            <span className="min-w-0 font-medium break-words">{title}</span>
            <span className="min-w-0 basis-full text-muted-foreground tabular-nums break-words @min-[40rem]/digest:basis-auto">{summary}</span>
          </span>
          <ChevronDown className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
        </button>
      </h2>
      {open && <div id={id}>{children}</div>}
    </article>
  );
}

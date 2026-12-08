"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The account's avatar: its initial on a neutral circle (owner, 2026-12-08 Q4: no stored account picture). */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const initial = (name.replace(/^@/, "").trim()[0] ?? "?").toUpperCase();
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-neutral-200 font-semibold text-neutral-700", className)}>
      {initial}
    </span>
  );
}

/** Text with its hashtags, mentions and links in the platform's link colour. */
export function Linked({ text, linkClass }: { text: string; linkClass: string }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+|@[\w.]+|https?:\/\/\S+)/u);
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className={linkClass}>{p}</span> : p))}</>;
}

/**
 * The platform's "… more" / "See more": the first `limit` characters (cut at a word), and the rest behind a button that
 * opens it here. Local only.
 */
export function Expandable({ text, limit, more, render, moreClass }: { text: string; limit: number; more: string; render: (t: string) => ReactNode; moreClass: string }) {
  const [open, setOpen] = useState(false);
  if (open || text.length <= limit) return <>{render(text)}</>;
  const cut = text.slice(0, limit);
  const at = cut.lastIndexOf(" ");
  const short = (at > limit * 0.6 ? cut.slice(0, at) : cut).replace(/\s+$/, "");
  return (
    <>
      {render(short)}
      <button type="button" onClick={() => setOpen(true)} className={cn("rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", moreClass)}>
        {more}
      </button>
    </>
  );
}

/** A platform's own type: system UI fonts, so the mock doesn't read as Espanda's own Inter. */
export const PLATFORM_FONT = { fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" } as const;

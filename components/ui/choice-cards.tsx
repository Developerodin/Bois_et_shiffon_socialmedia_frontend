"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";

// 4 is keyed to the cards' own width (the wrapper is a container), not the viewport: the studio's setup column is
// narrow at 1280 px with the side panel open, and four across there clips the names.
const COLUMNS = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-1 sm:grid-cols-3", 4: "grid-cols-2 @xl:grid-cols-4" } as const;

/**
 * One choice from a few, as cards with a title, an optional description and an optional meta line (a price, a ratio).
 * Native radios in labels: arrow keys move, one tab stop per group. Selected: a primary border, a tint and a check;
 * the ring is for keyboard focus only (primary and ring are one colour, and focus moves with the selection).
 * `leading` stands before the words (a person's circle), `tag` after the title.
 */
export function ChoiceCards<T extends string>({ legend, name, value, onChange, options, columns = 3 }: {
  legend: string;
  name: string;
  /** null: nothing chosen yet. */
  value: T | null;
  onChange: (v: T) => void;
  columns?: 1 | 2 | 3 | 4;
  options: readonly { value: T; title: string; description?: string; meta?: string; leading?: ReactNode; tag?: string }[];
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="@container">
        <div className={cn("grid gap-2", COLUMNS[columns])}>
          {options.map((o) => (
            <label
              key={o.value}
              className={cn("relative flex cursor-pointer flex-col gap-1 rounded-xl border border-border bg-card px-4 py-3 pr-9 text-sm transition-colors ring-offset-2 ring-offset-background hover:bg-muted has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", o.leading != null && "min-h-14 justify-center pl-16")}
            >
              <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="peer sr-only" />
              {o.leading != null ? <span aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2">{o.leading}</span> : null}
              {o.tag ? (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 break-words font-medium">{o.title}</span> <StatusBadge tone="muted">{o.tag}</StatusBadge>
                </span>
              ) : (
                <span className="font-medium">{o.title}</span>
              )}
              {o.description ? <span className="text-xs text-muted-foreground">{o.description}</span> : null}
              {o.meta ? <span className="text-xs font-medium text-muted-foreground">{o.meta}</span> : null}
              {value === o.value ? (
                <span className="absolute right-3 top-3 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
                  <Check className="size-3.5" />
                </span>
              ) : null}
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

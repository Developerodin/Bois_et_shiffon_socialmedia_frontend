"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A search box: what is typed shows at once and reaches `onChange` `debounceMs` after the last key (trimmed); a change
 * from elsewhere (Clear filters) shows in the box. `label` names it for screen readers (the placeholder is a hint).
 * Scout's idea list has its own copy of this (components/agents/drawer/idea-list.tsx); move it onto this one.
 */
export function SearchField({ value, onChange, label, placeholder, debounceMs = 300, maxLength = 120, className }: {
  value: string;
  onChange: (q: string) => void;
  label: string;
  placeholder?: string;
  debounceMs?: number;
  maxLength?: number;
  /** The wrapper's size in its row (e.g. `flex-1 basis-56`). */
  className?: string;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const t = setTimeout(() => onChange(text.trim()), debounceMs);
    return () => clearTimeout(t);
  }, [text, value, onChange, debounceMs]);
  return (
    <label className={cn("relative flex min-w-0 items-center", className)}>
      <span className="sr-only">{label}</span>
      <Search aria-hidden className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
      <Input type="search" value={text} maxLength={maxLength} placeholder={placeholder} onChange={(e) => setText(e.target.value)} className="h-8 pl-8 text-xs md:text-xs pointer-coarse:h-11" />
    </label>
  );
}

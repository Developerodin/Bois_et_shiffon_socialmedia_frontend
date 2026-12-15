"use client";

import { useFeatureOn } from "@/components/shell/features";
import { fromIdeaTitle } from "@/lib/idea-plan";
import { cn } from "@/lib/utils";

/** "From idea: <title>" under a post's title in the agents' panels; nothing without an idea or when the titles are the same. Flag `scout-ideas`. */
export function FromIdea({ item, className }: { item: { title: string; opportunity?: { title: string } | null }; className?: string }) {
  const on = useFeatureOn("scout-ideas");
  const idea = fromIdeaTitle(item);
  if (!on || !idea) return null;
  return <span className={cn("block break-words text-xs text-muted-foreground", className)}>From idea: <span className="text-foreground">{idea}</span></span>;
}

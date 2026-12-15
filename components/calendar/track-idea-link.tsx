"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFeatureOn } from "@/components/shell/features";
import { trackHref } from "@/lib/idea-track";
import { cn } from "@/lib/utils";
import { shallowClick } from "@/lib/workspace-view";

/** "Track this idea": the calendar's Track view on this idea, with all its posts. Flag `scout-ideas`, as Track. */
export function TrackIdeaLink({ id, title, className }: { id: string; title: string; className?: string }) {
  const on = useFeatureOn("scout-ideas");
  const pathname = usePathname();
  if (!on) return null;
  const href = trackHref(id);
  return (
    <Link href={href} aria-label={`Track this idea: ${title}`} onClick={(e) => shallowClick(e, href, pathname ?? "")} className={cn("inline-flex items-center rounded-sm text-xs font-medium text-primary-strong underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11", className)}>
      Track this idea
    </Link>
  );
}

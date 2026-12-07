"use client";

import Link from "next/link";
import { Globe } from "lucide-react";
import { useBrandZone } from "@/components/shell/brand-zone";
import { cn } from "@/lib/utils";

/** Where the business's zone is set (Settings > Time & scheduling). */
export const TIME_ZONE_SETTING = "/settings?tab=timezone";

/**
 * "Times are in UTC" with a link to set the zone, where times show, while the business has none (useBrandZone's
 * `set` false). Nothing while the zone is read, once it is set, or when it can't be read.
 */
export function BrandZoneNotice({ base, className }: { base: string | null; className?: string }) {
  const bz = useBrandZone(base);
  if (!bz.known || bz.set) return null;
  return (
    <p className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <Globe aria-hidden className="size-3.5 shrink-0" />
      <span>
        Times are in UTC: this business has no time zone yet.{" "}
        <Link href={TIME_ZONE_SETTING} className="font-medium text-primary-strong underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Set its time zone
        </Link>
      </span>
    </p>
  );
}

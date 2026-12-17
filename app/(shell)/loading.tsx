"use client";

import { usePathname } from "next/navigation";
import { CalendarLoading } from "@/components/calendar/calendar-skeletons";
import { SettingsLoading } from "@/components/settings/settings-skeletons";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { OverviewSkeleton } from "@/components/workspace/overview-skeletons";

/**
 * Every app page: shown the moment you click, until the page arrives (and lets Next prefetch up to here).
 * Client component only for usePathname: the Overview ("/") is a full-height board, every other page a centred column,
 * and a skeleton of the wrong shape makes the page jump when it arrives.
 * Settings draws the tab it opens on, the calendar its view.
 */
export default function Loading() {
  const pathname = usePathname();
  if (pathname === "/") return <OverviewSkeleton />;
  if (pathname === "/settings") return <SettingsLoading />;
  if (pathname === "/calendar" || pathname.startsWith("/calendar/")) return <CalendarLoading />;
  return (
    <div className="mx-auto max-w-5xl">
      <PageSkeleton />
    </div>
  );
}

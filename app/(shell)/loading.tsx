"use client";

import { usePathname } from "next/navigation";
import { ReportLoading, UrlHistoryLoading } from "@/components/performance/performance-skeletons";
import { BlogLoading } from "@/components/blog/blog-skeletons";
import { CalendarLoading } from "@/components/calendar/calendar-skeletons";
import { CrmLoading } from "@/components/crm/crm-skeletons";
import { ProductsLoading } from "@/components/products/products-skeletons";
import { SettingsLoading } from "@/components/settings/settings-skeletons";
import { AnalyticsLoading } from "@/components/social/analytics/analytics-skeletons";
import { SocialLoading } from "@/components/social/social-skeletons";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { CompetitorsLoading } from "@/components/workspace/competitors-skeletons";
import { OverviewSkeleton } from "@/components/workspace/overview-skeletons";

/**
 * Every app page: shown the moment you click, until the page arrives (and lets Next prefetch up to here).
 * Client component only for usePathname: the Overview ("/") is a full-height board, every other page a centred column,
 * and a skeleton of the wrong shape makes the page jump when it arrives.
 * Settings, the reports and Channels draw the tab they open on, the calendar its view.
 */
export default function Loading() {
  const pathname = usePathname();
  if (pathname === "/") return <OverviewSkeleton />;
  if (pathname === "/settings") return <SettingsLoading />;
  if (pathname === "/performance") return <ReportLoading page="growth" />;
  if (pathname === "/performance/url") return <UrlHistoryLoading />;
  if (pathname === "/ads") return <ReportLoading page="ads" />;
  if (pathname === "/social") return <SocialLoading />;
  if (pathname === "/social/analytics") return <AnalyticsLoading />;
  if (pathname === "/crm" || pathname.startsWith("/crm/")) return <CrmLoading />;
  if (pathname === "/products") return <ProductsLoading />;
  if (pathname === "/competitors") return <CompetitorsLoading />;
  if (pathname === "/blog") return <BlogLoading />;
  if (pathname === "/calendar" || pathname.startsWith("/calendar/")) return <CalendarLoading />;
  return (
    <div className="mx-auto max-w-5xl">
      <PageSkeleton />
    </div>
  );
}

"use client";

import { usePathname } from "next/navigation";
import { AgentsLoading } from "@/components/agents/agents-skeleton";
import { ReportLoading, UrlHistoryLoading } from "@/components/performance/performance-skeletons";
import { BlogLoading } from "@/components/blog/blog-skeletons";
import { CalendarLoading } from "@/components/calendar/calendar-skeletons";
import { ContextRouteLoading } from "@/components/context/context-skeleton";
import { DigestLoading } from "@/components/digest/digest-skeleton";
import { LibraryLoading } from "@/components/library/library-skeleton";
import { PhotoshootLoading } from "@/components/photoshoot/photoshoot-skeletons";
import { ReelsLoading } from "@/components/reels/reels-skeletons";
import { ConnectionsLoading, SettingsLoading } from "@/components/settings/settings-skeletons";
import { CrmLoading } from "@/components/crm/crm-skeletons";
import { ProductsLoading } from "@/components/products/products-skeletons";
import { AnalyticsLoading } from "@/components/social/analytics/analytics-skeletons";
import { SocialLoading } from "@/components/social/social-skeletons";
import { ProjectsLoading, TasksLoading } from "@/components/tasks/tasks-skeletons";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { CompetitorPageLoading } from "@/components/workspace/competitor-page-loading";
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
  if (pathname.startsWith("/competitors/")) return <CompetitorPageLoading />;
  if (pathname === "/blog") return <BlogLoading />;
  if (pathname === "/calendar" || pathname.startsWith("/calendar/")) return <CalendarLoading />;
  if (pathname === "/tasks") return <TasksLoading />;
  if (pathname === "/projects" || pathname.startsWith("/projects/")) return <ProjectsLoading />;
  if (pathname === "/agents") return <AgentsLoading />;
  if (pathname === "/library") return <LibraryLoading />;
  if (pathname === "/photoshoot" || pathname.startsWith("/photoshoot/")) return <PhotoshootLoading one={pathname !== "/photoshoot"} />;
  if (pathname === "/reels" || pathname.startsWith("/reels/")) return <ReelsLoading one={pathname !== "/reels"} />;
  if (pathname === "/context") return <ContextRouteLoading />;
  if (pathname === "/connections") return <ConnectionsLoading />;
  if (pathname === "/digest") return <DigestLoading />;
  return (
    <div className="mx-auto max-w-5xl">
      <PageSkeleton />
    </div>
  );
}

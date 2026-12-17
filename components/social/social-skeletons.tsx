"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Newspaper } from "lucide-react";
import { STRIP_COLLAPSED_KEY, WorkflowStripSkeleton } from "@/components/agents/workflow-strip-skeleton";
import { PlotBars } from "@/components/data/report-bars";
import { Control, Line } from "@/components/settings/settings-skeletons";
import { useFeatureOn } from "@/components/shell/features";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { PageSection } from "@/components/ui/page-section";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { channelById, type ReadChannel } from "@/lib/analytics-channels";
import { analyticsHref } from "@/lib/channel-analytics";
import { channelIcon, type ChannelIcon } from "@/lib/post-labels";
import { SOCIAL_ROWS } from "@/lib/social-channels";
import type { AnalyticsChannel } from "@/shared";

/**
 * What the Channels page shows while it loads: its real cards and known words, with grey bars where its data goes. The
 * route (loading.tsx) and each part's own load draw the same ones, so nothing moves between them.
 */

/** The figures' names; `accounts` only for people who may read the connections. */
export const FIGURES = { accounts: "Connected accounts", scheduled: "Scheduled", awaiting: "Awaiting approval" };
export const FIGURE_GRID = "grid grid-cols-3 gap-2 sm:gap-3";
export const FIGURE_CARD = "min-w-0 rounded-card border border-card-line bg-card px-3 py-3 sm:px-4";
export const FigureBar = () => <Line w="w-10" h="h-[30px]" />;

export const CHANNELS_SECTION = { id: "channels", title: "Your channels", description: "Open a channel to plan it on its own calendar.", className: "pt-1" };
export const BLOG_ROW = { icon: Newspaper, label: "Blog", blurb: "Articles for the store's blog" };
export const CHANNEL_LIST = "-mx-2 flex flex-col divide-y divide-border @container/social";
// Identity, connection, next post, its date, approvals, the arrow: one template for every row (the blog's too) once the
// list is 54rem wide (a container query: the sidebar and the docked assistant narrow the page, not the window), so the
// columns line up whatever a row holds; a stacked card under that. The minimums add up to ~51.5rem with the gaps.
export const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-2 py-3 @min-[54rem]/social:gap-x-5 @min-[54rem]/social:min-h-[5.25rem] @min-[54rem]/social:grid-cols-[minmax(9.5rem,1.05fr)_minmax(8.75rem,0.9fr)_minmax(10rem,2fr)_minmax(7.5rem,0.95fr)_minmax(8.25rem,0.8fr)_1.25rem] @min-[54rem]/social:items-center";

/** A row's channel; without `href` (loading) its name is no link. */
export function RowName({ icon: Icon, label, blurb, href }: { icon: ChannelIcon; label: string; blurb: string; href?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent">
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0">
        {/* The name is the row's link; its ::after covers the row, so the whole row opens the calendar. */}
        {href ? (
          <Link href={href} className="font-medium after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none">
            {label}
          </Link>
        ) : <span className="font-medium">{label}</span>}
        <p className="line-clamp-2 text-xs text-muted-foreground">{blurb}</p>
      </div>
    </div>
  );
}

/** Facebook Pages and Instagram are two logins on Connections (the server's META and INSTAGRAM providers). */
export const MetaNote = () => (
  <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
    Meta is Facebook Pages and Instagram, which connect separately: it reads Partially connected while only one is. The Instagram row is that same Instagram connection.
  </p>
);

export function FiguresSkeleton({ accounts = true }: { accounts?: boolean }) {
  return (
    <LoadingArea label="Loading the figures" className={FIGURE_GRID}>
      {Object.values(FIGURES).slice(accounts ? 0 : 1).map((label) => (
        <div key={label} className={FIGURE_CARD}>
          <p className="truncate text-xs text-muted-foreground">{label}</p>
          <FigureBar />
        </div>
      ))}
    </LoadingArea>
  );
}

/** `accounts`: the connections may be read, so the line on Meta's two logins follows. */
export function ChannelsSkeleton({ accounts = true, blog }: { accounts?: boolean; blog: boolean }) {
  const rows = SOCIAL_ROWS.map((r) => ({ icon: channelIcon(r.filter), label: r.label as string, blurb: r.blurb as string }));
  const cell = "col-span-2 @min-[54rem]/social:col-span-1";
  return (
    <LoadingArea label="Loading channels">
      <div className={CHANNEL_LIST}>
        {(blog ? [...rows, BLOG_ROW] : rows).map((r) => (
          <div key={r.label} className={ROW}>
            <RowName {...r} />
            <span className="size-4 @min-[54rem]/social:order-last" />
            <div className={cell}><Bar className="h-[22px] w-28" /></div>
            <div className={cell}><Line w="w-48" /></div>
            <Line w="w-20" h="h-4" />
            <div className="flex justify-end"><Bar className="w-20" /></div>
          </div>
        ))}
      </div>
      {accounts ? <MetaNote /> : null}
    </LoadingArea>
  );
}

const ACCOUNTS = [
  { channel: "facebook", label: "Facebook Page", icon: channelIcon("FACEBOOK_POST") },
  { channel: "instagram", label: "Instagram", icon: channelIcon("instagram") },
] as const;

/**
 * The Facebook Page and Instagram account over the last 28 days (GET insights/channel, live from Meta, cached 15 min on
 * the server): figures and the daily chart (`numbers`), side by side when there's room. The Analytics page
 * (/social/analytics) has the rest (engagement breakdown, countries, best posts).
 */
export function AccountCards({ numbers }: { numbers: (channel: AnalyticsChannel) => ReactNode }) {
  return (
    <PageSection
      id="analytics"
      title="Analytics"
      description="Last 28 days, read from Meta."
      actions={
        <Link href={analyticsHref()} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Open analytics
        </Link>
      }
    >
      <div className="@container/analytics">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 @min-[56rem]/analytics:grid-cols-2">
          {ACCOUNTS.map((a) => (
            <div key={a.channel} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-medium">
                  <a.icon aria-hidden className="size-4" />
                  {a.label}
                </span>
                <Link href={analyticsHref(a.channel)} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  Full analytics
                </Link>
              </div>
              {numbers(a.channel)}
            </div>
          ))}
        </div>
      </div>
    </PageSection>
  );
}

/** AccountNumbers to come, as the Channels page shows them (compact). */
export function AccountSkeleton({ channel }: { channel: AnalyticsChannel }) {
  const spec = channelById(channel) as ReadChannel;
  return (
    <LoadingArea label={`Loading ${spec.label} numbers`} className="@container flex min-w-0 flex-col gap-4">
      <Line w="w-48" />
      <div className="grid grid-cols-2 gap-4 @min-[28rem]:grid-cols-3 @min-[46rem]:grid-cols-5">
        {["Followers", ...spec.tiles.map((m) => m.label)].map((label) => (
          <div key={label}>
            <Line w="w-16" h="h-8" />
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      <div>
        <div className="mb-1"><Line w="w-32" h="h-4" /></div>
        <PlotBars className="aspect-[360/140] @xl:aspect-[720/140]" />
      </div>
    </LoadingArea>
  );
}

/** /social's loading state. The viewer's permissions aren't known yet and are taken as yes: without one, its part's place closes. */
export function SocialLoading() {
  const blog = useFeatureOn("blog");
  const { value: collapsed } = useStoredChoice(STRIP_COLLAPSED_KEY, (raw) => raw === "1", false);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[min(100%,30rem)] flex-1"><FiguresSkeleton /></div>
        <div aria-hidden="true" className="flex max-w-full flex-wrap gap-2">
          {["w-34", "w-32", "w-21", "w-34"].map((w, i) => <Control key={i} className={`h-8 ${w}`} w="w-full" />)}
        </div>
      </div>
      <WorkflowStripSkeleton collapsed={collapsed} />
      <PageSection {...CHANNELS_SECTION}><ChannelsSkeleton blog={blog} /></PageSection>
      <AccountCards numbers={(c) => <AccountSkeleton channel={c} />} />
    </div>
  );
}

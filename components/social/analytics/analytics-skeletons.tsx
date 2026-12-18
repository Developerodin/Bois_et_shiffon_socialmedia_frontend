"use client";

import { useSearchParams } from "next/navigation";
import { TrendBars } from "@/components/data/report-bars";
import { Line } from "@/components/settings/settings-skeletons";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { byHandNow, CHANNELS, channelById, RANGES, type Channel, type Range, type ReadChannel } from "@/lib/analytics-channels";
import { cn } from "@/lib/utils";
import { AnalyticsMetricGridSkeleton } from "./analytics-metric-card";
import { ChannelAnalyticsHeader, type HeaderStatus } from "./channel-analytics-header";
import { CHANNEL_ICON } from "./channel-icons";
import { ChannelSidebar } from "./channel-sidebar";
import { DateRangeSelector } from "./date-range-selector";
import { ManualCard, Planned } from "./manual-publishing-state";

/** A hand-published channel's header: known without reading anything. */
export const BY_HAND: { identity: string; status: HeaderStatus } = { identity: "Published by hand", status: { label: "Manual publishing", tone: "muted" } };

const CARD = "min-w-0 rounded-card border border-card-line bg-card p-4 sm:p-5";

/** A read channel's numbers to come (analytics-view.tsx Numbers): its figures by name, its chart, and what follows on Instagram and Pinterest. */
export function ChannelSkeleton({ channel }: { channel: ReadChannel }) {
  const audience = channel.id === "instagram"; // the only one whose platform names its followers' countries
  return (
    <LoadingArea label="Loading numbers" className="flex flex-col gap-4">
      <AnalyticsMetricGridSkeleton figures={[{ label: "Followers" }, ...channel.tiles]} />
      {channel.more.length ? (
        <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-card border border-card-line bg-card px-4 py-3 text-sm">
          {channel.more.map((m) => <span key={m.key}><Bar>{`     ${m.label}`}</Bar></span>)}
        </div>
      ) : null}
      {/* The notice on missing Page post numbers, there until Meta's app review. */}
      {channel.id === "facebook" ? <Bar className="h-22 rounded-inset" /> : null}
      <div className={CARD}><TrendBars figures={channel.series.map((s) => s.label)} about byDay /></div>
      {channel.posts ? (
        <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4", audience && "@min-[56rem]/panel:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]")}>
          {audience ? <div className={CARD}><Rows /></div> : null}
          <div className={CARD}><Rows /></div>
        </div>
      ) : null}
    </LoadingArea>
  );
}

const Rows = () => (
  <>
    <Line w="w-24" />
    <Line w="w-48" h="h-[18px]" />
    <div className="mt-3 divide-y divide-border">
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className="py-2.5"><Line w="w-full max-w-80" /><Line w="w-32" h="h-[18px]" /></div>)}
    </div>
  </>
);

/** ChannelReport before its page is there: the header's known words (inert: nothing to press yet) over the skeleton. `days`: the period in the header, on the Analytics page. */
export function ChannelLoading({ channel, days }: { channel: Channel; days?: Range }) {
  const icon = CHANNEL_ICON[channel.id];
  const manual = channel.kind === "manual";
  const hand = byHandNow(channel, "unknown");
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div inert>
        <ChannelAnalyticsHeader icon={icon} label={channel.label} identity={hand ? BY_HAND.identity : " "} status={hand ? BY_HAND.status : null} controls={!manual && days ? <DateRangeSelector value={days} onChange={() => {}} /> : null} calendar={channel.calendar} compact={!days} />
      </div>
      <div className="@container/panel min-w-0">
        {manual ? (
          <LoadingArea label="Loading planned posts">
            <div inert><ManualCard channel={channel} hand={hand || null} icon={icon} aside={<Planned channel={channel} posts={null} fmt={String} />} /></div>
          </LoadingArea>
        ) : <ChannelSkeleton channel={channel} />}
      </div>
    </section>
  );
}

/** /social/analytics' loading state: the rail and the header are known; the channel and the period are in the address. */
export function AnalyticsLoading() {
  const q = useSearchParams();
  const channel = channelById(q.get("account") ?? "") ?? channelById("instagram")!;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <div className="@container/an">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 @min-[60rem]/an:grid-cols-[14rem_minmax(0,1fr)]">
          <div inert className="min-w-0">
            <ChannelSidebar items={CHANNELS.map((c) => ({ channel: c, conn: { name: null, state: "unknown" } }))} current={channel.id} onSelect={() => {}} />
          </div>
          <ChannelLoading channel={channel} days={RANGES.find((r) => r === Number(q.get("days"))) ?? 28} />
        </div>
      </div>
    </div>
  );
}

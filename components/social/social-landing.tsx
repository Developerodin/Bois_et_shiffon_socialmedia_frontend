"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useBrandTimes, type BrandTimes } from "@/components/shell/brand-zone";
import { AccountNumbers } from "@/components/social/channel-analytics";
import { ChannelConnection, useChannelConnections, type Conns } from "@/components/social/channel-connection";
import { AccountCards, BLOG_ROW, CHANNEL_LIST, CHANNELS_SECTION, ChannelsSkeleton, FIGURE_CARD, FIGURE_GRID, FigureBar, FIGURES, FiguresSkeleton, MetaNote, ROW, RowName } from "@/components/social/social-skeletons";
import { WorkflowStripSkeleton } from "@/components/agents/workflow-strip-skeleton";
import { AgentWorkflowStrip } from "@/components/agents/agent-workflow-strip";
import { PlanWithAgents } from "@/components/agents/plan-with-agents";
import { LoadFailed } from "@/components/ui/load-failed";
import { PageSection } from "@/components/ui/page-section";
import { Bar, Reveal } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Peek } from "@/components/workspace/peek";
import { summaryUrl } from "@/components/workspace/page-reads";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { usePeek } from "@/components/workspace/use-peek";
import { useWorkflowPeek, WorkflowPeekBody } from "@/components/workspace/workflow-peek";
import type { ContentItem } from "@/components/workspace/content-panels";
import { calendarHref } from "@/lib/calendar-filter";
import { channelIcon, channelLabel, STATUS_LABEL } from "@/lib/post-labels";
import { attentionPosts, connectionState, landingCounts, NOT_YET, providersOf, rowByHand, rowDisconnected, rowSummary, SOCIAL_ROWS, type ChannelSummary, type SocialRow } from "@/lib/social-channels";
import { agentsPlan } from "@/lib/workflow";
import { namesItem, navigate, peekKey, viewToSearch, type View, type WorkflowPeekView } from "@/lib/workspace-view";
import { zonedDayTime } from "@/lib/zoned-time";

type Summary = { channels: ChannelSummary[] };
// Module-level: useJob restarts its polling when `pick` changes.
const pickSummary = (d: Summary) => d.channels;
const pickItems = (d: { items: ContentItem[] }) => d.items;
const CONNECTIONS = "/connections";

/**
 * The Social & Content page (opened from the calendar's Channels button): three figures, one row per channel with its connection, its next planned post
 * and how many posts wait for approval (a row opens the Content calendar filtered to it), then the posts awaiting
 * approval and the next ones going out. Counts come from GET content/summary, the posts from the calendar's list
 * (GET content), the connections from GET connections (only for roles that hold CONNECTIONS_READ: `canSeeConnections`).
 * `canManageConnections` (integrations.manage) offers Connect and Manage, as the Connections page does. The workflow
 * card opens its agents and Scout's ideas in a side peek here (WorkflowPeek).
 */
export function SocialLanding({ workspaceId, brandId, canSeeConnections, canManageConnections, blogOn, actions, canSeeAnalytics = false, perms = [] }: { workspaceId: string; brandId: string; canSeeConnections: boolean; canManageConnections: boolean; blogOn: boolean; /** The page's buttons, at the right end of the figures' row. */ actions?: ReactNode; /** analytics.read: the Facebook Page and Instagram numbers. */ canSeeAnalytics?: boolean; /** The brand permissions: agents.run offers Create with agents, agents.read the workflow strip. */ perms?: string[] }) {
  const base = `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/brands/${encodeURIComponent(brandId)}`;
  const { data, failed, reload } = useJob(summaryUrl(base), { pick: pickSummary as (d: never) => ChannelSummary[], intervals: JOB_INTERVALS.socialLanding });
  // ponytail: the calendar's list (open posts + 30 days, 200 rows) feeds the Scheduled figure and the short lists; a brand
  // past 200 open posts (undated ones sort first) undercounts them. A scheduled count in content/summary is the upgrade.
  const posts = useJob(`${base}/content`, { pick: pickItems as (d: never) => ContentItem[], intervals: JOB_INTERVALS.socialLanding });
  const conns = useChannelConnections(workspaceId, brandId, canSeeConnections);
  // One wizard for the rows' Create posts with AI, opened on a row's channel (kept while it closes, so it doesn't change).
  const times = useBrandTimes(base);
  const [rowFilter, setRowFilter] = useState<string | undefined>(undefined);
  const [rowWizard, setRowWizard] = useState(false);
  const canRun = perms.includes("agents.run");

  return (
    <>
      {/* One row: the figures fill the width, the page's buttons at its right end; under each other on a narrow page. */}
      <div className="flex flex-wrap items-center gap-3">
        {/* A failed load says so in Your channels. */}
        <div className="min-w-[min(100%,30rem)] flex-1">
          <Reveal loading={!data}>
            {data ? <Figures summary={data} items={posts.data} itemsFailed={posts.failed} conns={conns} /> : !failed && <FiguresSkeleton accounts={conns !== "hidden"} />}
          </Reveal>
        </div>
        <div className="flex max-w-full flex-wrap gap-2">
          <PlanWithAgents base={base} perms={perms} conns={conns} label="Create with agents" variant="outline" />
          {actions}
        </div>
      </div>
      <WorkflowPeek workspaceId={workspaceId} brandId={brandId} perms={perms} conns={conns} />
      <PageSection {...CHANNELS_SECTION}>
        <Reveal loading={!data}>
        {!data ? (
          failed ? <LoadFailed what="the channels" onRetry={reload} /> : <ChannelsSkeleton accounts={conns !== "hidden"} blog={blogOn} />
        ) : (
          <>
            <ul className={CHANNEL_LIST}>
              {SOCIAL_ROWS.map((row) => (
                <ChannelRow key={row.key} row={row} summary={data} conns={conns} times={times} canManage={canManageConnections} onCreate={canRun && agentsPlan(row.filter) ? () => { setRowFilter(row.filter); setRowWizard(true); } : undefined} />
              ))}
              {blogOn && <BlogRow />}
            </ul>
            {conns !== "hidden" && <MetaNote />}
          </>
        )}
        </Reveal>
      </PageSection>
      <PlanWithAgents base={base} perms={perms} conns={conns} filter={rowFilter} open={rowWizard} onOpenChange={setRowWizard} />
      {canSeeAnalytics && <AccountCards numbers={(c) => <AccountNumbers base={base} channel={c} titled={false} compact />} />}
      {posts.data && <Attention items={posts.data} times={times} />}
    </>
  );
}

/**
 * The workflow card and its side peek (?agent=<key>, ?peek=ideas), fixed to the window's right edge over the page, as
 * /competitors does: /social has no post peek, so a post opens on the calendar.
 */
function WorkflowPeek({ workspaceId, brandId, perms, conns }: { workspaceId: string; brandId: string; perms: string[]; conns: Conns }) {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const hrefFor = useCallback((v: View) => {
    const s = viewToSearch(v, window.location.search, pathname);
    return s.startsWith("?") ? `${pathname}${s}` : s;
  }, [pathname]);
  const show = (v: View) => navigate(router, hrefFor(v), pathname);
  const wf = useWorkflowPeek({ workspaceId, brandId, perms, query, go: show });
  // Any other item, a malformed one or an agent this brand doesn't have is taken out in place, so Back skips it.
  const bad = (!wf.view && namesItem(query)) || wf.bad;
  useEffect(() => {
    if (bad) navigate(router, hrefFor({ kind: "home" }), pathname, "replace");
  }, [bad, router, hrefFor, pathname]);
  const peek = usePeek(wf.item);
  const shown = peek.shown ? (peek.shown.view as WorkflowPeekView) : null;
  return (
    <>
      <AgentWorkflowStrip base={wf.base} perms={perms} conns={conns} onOpenAgent={(key) => show({ kind: "agent", key })} onOpenIdeas={() => show({ kind: "panel", id: "ideas" })} loading={(collapsed) => <WorkflowStripSkeleton collapsed={collapsed} />} />
      {peek.shown && shown && (
        <Peek placement="page" open={peek.live} title={peek.shown.title} crumb={peek.shown.crumb} onClose={() => show({ kind: "home" })} onExited={peek.onExited} asideRef={peek.ref}>
          {/* Keyed by item: another agent remounts fresh. */}
          <Fragment key={peekKey(shown)}>
            <WorkflowPeekBody view={shown} live={peek.live} base={wf.base} workspaceId={workspaceId} brandId={brandId} perms={perms} agents={wf.agents} agentsFailed={wf.agentsFailed} autoRunKey={wf.autoRunKey} onRunScout={wf.runScout} onOpenPost={(id) => router.push(`/calendar?post=${encodeURIComponent(id)}`)} onOpenPosts={() => router.push("/calendar")} />
          </Fragment>
        </Peek>
      )}
    </>
  );
}

/** Connected accounts, scheduled posts and posts awaiting approval, each linking to where it is counted. A figure whose own read is still going is a bar. */
function Figures({ summary, items, itemsFailed, conns }: { summary: ChannelSummary[]; items: ContentItem[] | null; itemsFailed: boolean; conns: Conns }) {
  const n = landingCounts(summary, items ?? [], conns && typeof conns === "object" ? conns.list : null);
  const figure = (label: string, value: number | null | undefined, href: string) => (
    <div key={label} className={FIGURE_CARD}>
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd>
        {value === undefined ? (
          <>
            <FigureBar />
            <span className="sr-only">Loading</span>
          </>
        ) : value === null ? (
          <span className="text-2xl leading-tight text-muted-foreground" aria-label="Not loaded">
            —
          </span>
        ) : (
          <Link href={href} className="rounded text-2xl font-semibold leading-tight tracking-tight tabular-nums underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {value}
          </Link>
        )}
      </dd>
    </div>
  );
  return (
    <dl aria-label="Channels at a glance" className={FIGURE_GRID}>
      {/* Accounts connected for publishing. */}
      {conns !== "hidden" && figure(FIGURES.accounts, conns === null ? undefined : n.accounts, CONNECTIONS)}
      {figure(FIGURES.scheduled, items ? n.scheduled : itemsFailed ? null : undefined, calendarHref({ status: "scheduled" }))}
      {figure(FIGURES.awaiting, n.awaiting, calendarHref({ status: "awaiting" }))}
    </dl>
  );
}

const ACTION = "relative z-10 inline-flex h-6 items-center rounded-control border border-control bg-card px-2.5 text-xs pointer-coarse:h-11 font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
// Manage is secondary: a quiet text action beside the badge, shown on the row's hover or its own focus where a pointer
// can hover; on touch screens (no hover) it always shows.
const GHOST = "relative z-10 rounded px-1 text-xs text-muted-foreground underline-offset-4 transition-opacity hover:text-foreground hover:underline focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100";
const ROW_LINK = "relative z-10 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const ROW_SHELL = "group/row relative rounded-lg transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring hover:bg-muted/60";
const ARROW = "size-4 shrink-0 self-center text-muted-foreground transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-foreground @min-[54rem]/social:order-last";

/** `onCreate`: Create posts with AI on this row's channel (agents.run, and only rows the agents plan). */
function ChannelRow({ row, summary, conns, times, canManage, onCreate }: { row: SocialRow; summary: ChannelSummary[]; conns: Conns; times: BrandTimes; canManage: boolean; onCreate?: () => void }) {
  const { awaiting, next } = rowSummary(summary, row.filter);
  const cut = rowDisconnected(summary, row.filter);
  const providers = providersOf(row.filter);
  const state = conns && typeof conns === "object" ? connectionState(providers, conns.list, conns.names) : null;
  // Connect while any of its connections isn't working; Manage once all are. Only for people who manage connections.
  // LinkedIn and X by hand can still be connected, once the server offers it; until then the row says so.
  const hand = rowByHand(summary, row.filter);
  const shut = providers.find((p) => p in NOT_YET && !(conns && typeof conns === "object" && conns.open?.has(p)));
  const closed = !!shut;
  const action = !canManage || !state || state.kind === "manual" || (closed && state.kind === "none") ? null : state.kind === "connected" || closed ? "Manage" : state.kind === "reconnect" ? "Reconnect" : "Connect";
  return (
    <li className={`${ROW_SHELL} ${ROW}`}>
      <RowName icon={channelIcon(row.filter)} label={row.label} blurb={row.blurb} href={calendarHref({ channel: row.filter })} />
      <ChevronRight aria-hidden className={ARROW} />
      <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @min-[54rem]/social:col-span-1 @min-[54rem]/social:flex-col @min-[54rem]/social:flex-nowrap @min-[54rem]/social:items-start">
        {conns === null && !hand ? (
          <>
            <Bar className="h-[22px] w-28" />
            <span className="sr-only">Checking connection…</span>
          </>
        ) : (
          <ChannelConnection
            filter={row.filter}
            conns={conns}
            byHand={hand}
            action={
              action === "Manage" && (
                <Link href={CONNECTIONS} aria-label={`Manage ${row.label}`} className={GHOST}>
                  Manage
                </Link>
              )
            }
          />
        )}
        {action && action !== "Manage" && (
          <Link href={CONNECTIONS} aria-label={`${action} ${row.label}`} className={ACTION}>
            {action}
          </Link>
        )}
        {canManage && shut && state?.kind === "none" && <p className="text-xs text-muted-foreground">{NOT_YET[shut]}</p>}
        {/* Owner answer 6: future posts planned here can't go out until the channel is connected; they stay drafts. */}
        {cut > 0 && (
          <Link href={calendarHref({ channel: row.filter })} aria-label={`${row.label}: ${cut} planned ${cut === 1 ? "post" : "posts"} can't go out, the channel isn't connected`} className={`${ROW_LINK} rounded-badge`}>
            <StatusBadge tone="warn">{cut} planned, not connected</StatusBadge>
          </Link>
        )}
        {onCreate && (
          <button type="button" onClick={onCreate} aria-label={`Create posts with AI for ${row.label}`} className={ACTION}>
            Create posts with AI
          </button>
        )}
      </div>
      <div className="col-span-2 flex min-w-0 items-center gap-2 text-sm @min-[54rem]/social:col-span-1">
        {next ? (
          // Above the row's link (relative z-10), so it opens this post rather than the channel.
          <Link href={calendarHref({ channel: row.filter }, next.id)} title={next.title} aria-label={`${row.label}, next: ${next.title}, ${times.fmt(next.scheduledFor)}, ${STATUS_LABEL[next.status] ?? next.status}`} className={`${ROW_LINK} flex min-w-0 items-center gap-2 hover:underline @min-[54rem]/social:flex-col @min-[54rem]/social:items-start @min-[54rem]/social:gap-1`}>
            <span className="max-w-full truncate @min-[54rem]/social:line-clamp-2 @min-[54rem]/social:whitespace-normal">{next.title}</span>
            <StatusBadge quiet status={next.status}>
              {STATUS_LABEL[next.status] ?? next.status}
            </StatusBadge>
          </Link>
        ) : (
          <span className="text-muted-foreground">Nothing scheduled</span>
        )}
      </div>
      {/* The column has room for the brand's time only: the viewer's own is its tooltip (and in the link's name). */}
      <div title={next ? (times.yours(next.scheduledFor) ?? undefined) : undefined} className="whitespace-nowrap text-xs tabular-nums text-muted-foreground @min-[54rem]/social:text-sm">
        {next ? zonedDayTime(next.scheduledFor, times.zones.brand) : null}
      </div>
      <div className="flex items-center justify-end">
        {awaiting ? (
          <Link href={calendarHref({ channel: row.filter, status: "awaiting" })} aria-label={`${row.label}: ${awaiting} awaiting approval`} className={`${ROW_LINK} rounded-badge`}>
            <StatusBadge tone="info">{awaiting} awaiting approval</StatusBadge>
          </Link>
        ) : (
          <span className="text-xs text-muted-foreground">None waiting</span>
        )}
      </div>
    </li>
  );
}

/** The blog isn't on the calendar: its articles have no publish date yet, so the row says so instead of showing 0. */
function BlogRow() {
  return (
    <li className={`${ROW_SHELL} ${ROW}`}>
      <RowName {...BLOG_ROW} href="/blog" />
      <ChevronRight aria-hidden className={ARROW} />
      <div className="hidden @min-[54rem]/social:block" />
      <div className="col-span-2 text-sm text-muted-foreground @min-[54rem]/social:col-span-1">Articles live on the Blog page</div>
      <div className="hidden @min-[54rem]/social:block" />
      <div className="text-right text-xs text-muted-foreground">
        <span aria-hidden>—</span>
        <span className="sr-only">Approvals not counted</span>
      </div>
    </li>
  );
}

/** Posts awaiting approval and the next ones going out, from the calendar's list; nothing when both are empty. */
function Attention({ items, times }: { items: ContentItem[]; times: BrandTimes }) {
  const { awaiting, upcoming } = attentionPosts(items, new Date());
  if (!awaiting.length && !upcoming.length) return null;
  // Two equal columns once there's room for both (a container query, as for the rows), stacked under that.
  return (
    <div className="@container/attention">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 @min-[48rem]/attention:grid-cols-2">
        <PostList id="awaiting" title="Awaiting approval" times={times} posts={awaiting} more={calendarHref({ status: "awaiting" })} empty="Nothing waiting for approval." />
        <PostList id="upcoming" title="Coming up" times={times} posts={upcoming} more="/calendar" empty="Nothing planned yet." />
      </div>
    </div>
  );
}

/** The posts with their time in the brand's zone; the row has room for that one only, so the viewer's own is its tooltip. */
function PostList({ id, title, times, posts, more, empty }: { id: string; title: string; times: BrandTimes; posts: ContentItem[]; more: string; empty: string }) {
  return (
    <PageSection
      id={id}
      title={title}
      actions={
        <Link href={more} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Open in calendar
        </Link>
      }
      className="px-3 py-2"
    >
      {!posts.length && <p className="px-2 py-1.5 text-sm text-muted-foreground">{empty}</p>}
      <ul className="flex flex-col">
        {posts.map((p) => {
          const Icon = channelIcon(p.channel);
          return (
            <li key={p.id}>
              <Link href={calendarHref({}, p.id)} title={p.title} className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="sr-only">{channelLabel(p.channel)}: </span>
                <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
                <span title={p.scheduledFor ? (times.yours(p.scheduledFor) ?? undefined) : undefined} className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {p.scheduledFor ? zonedDayTime(p.scheduledFor, times.zones.brand) : "No date"}
                </span>
                <StatusBadge quiet status={p.status}>
                  {STATUS_LABEL[p.status] ?? p.status}
                </StatusBadge>
              </Link>
            </li>
          );
        })}
      </ul>
    </PageSection>
  );
}

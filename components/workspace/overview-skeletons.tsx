"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, Compass, FileText, Gauge, GripVertical, ListChecks, ScanSearch, SquareTerminal } from "lucide-react";
import { Badge, Control, Line, Two } from "@/components/settings/settings-skeletons";
import { useFeatureOn } from "@/components/shell/features";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { sanitize, type Layout, type Preset } from "@/lib/board-layout";
import { cn } from "@/lib/utils";
import { PANEL_IDS, type PanelId } from "@/lib/workspace-view";
import { ROWS } from "@/components/ui/skeleton-rows";

/**
 * What the Overview shows while it loads: the board as this browser keeps it, each panel with grey bars in its own
 * shape. The route (the shell's loading.tsx) draws the same areas as each panel's own load, so nothing moves between
 * them. Roles and the business aren't known to the route: a part this person can't see closes when the page arrives.
 */

export const BOARD_KEY = "ws.layout.v1";
export const PRESETS: Preset<PanelId>[] = [
  {
    name: "Focus",
    description: "Context, today and agents, agents feed",
    layout: { columns: [{ id: "a", size: 1, panels: ["context"] }, { id: "b", size: 2.2, panels: ["home"] }, { id: "c", size: 1.3, panels: ["feed"] }], collapsed: [] },
  },
  {
    // The content calendar has its own page now (/calendar); a saved copy of this preset loses it the same way.
    name: "Content team",
    description: "Ideas, today and agents",
    layout: { columns: [{ id: "a", size: 1.1, panels: ["ideas"] }, { id: "b", size: 1.8, panels: ["home"] }], collapsed: [] },
  },
  {
    name: "Classic",
    description: "Context, analytics, agents feed",
    layout: { columns: [{ id: "a", size: 1, panels: ["context"] }, { id: "b", size: 1.15, panels: ["analytics"] }, { id: "c", size: 1.15, panels: ["feed"] }], collapsed: [] },
  },
  {
    name: "Operator",
    description: "Agents and live log side by side",
    layout: { columns: [{ id: "a", size: 1, panels: ["context", "analytics"] }, { id: "b", size: 1.8, panels: ["home", "log"] }, { id: "c", size: 1.2, panels: ["feed"] }], collapsed: [] },
  },
];
export const PANEL_HEAD: Record<PanelId, { title: string; icon: ReactNode }> = {
  context: { title: "Context", icon: <FileText /> },
  home: { title: "Today & agents", icon: <ScanSearch /> },
  ideas: { title: "Ideas", icon: <Compass /> },
  analytics: { title: "Analytics", icon: <Gauge /> },
  feed: { title: "Agents feed", icon: <ListChecks /> },
  log: { title: "Agent Log", icon: <SquareTerminal /> },
};
/** The phone tabs' order. */
const TABS: PanelId[] = ["context", "home", "analytics", "feed", "ideas", "log"];

/** ListRow's shape: a mark, a title and, with `meta`, a smaller line. */
const Row = ({ mark = "size-4", meta }: { mark?: string; meta?: boolean }) => (
  <div className="flex min-h-14 items-center gap-3 px-3 py-2">
    <Bar className={mark} />
    <div className="min-w-0 flex-1">{meta ? <Two a="w-3/4" b="w-28" /> : <Line w="w-3/4" />}</div>
  </div>
);
/** Today's and Next 7 days' bordered rows. */
const BoxRows = ({ button }: { button?: boolean }) => (
  <div className="divide-y divide-border rounded-xl border border-border">
    {ROWS.map((r) => (
      <div key={r} className="flex items-center gap-3 px-4 py-3">
        <Bar className="size-8 rounded-lg" />
        <div className="min-w-0 flex-1"><Line w={r === 1 ? "w-1/2" : "w-2/3"} /></div>
        {button ? <Control className="h-8 w-20" /> : <Line w="w-16" h="h-4" />}
      </div>
    ))}
  </div>
);

export const ActivityLoading = () => <LoadingArea label="Loading the latest activity"><Line w="w-64" /></LoadingArea>;

/* Context */
export const SummaryLoading = () => (
  <LoadingArea label="Loading your brand summary" className="mt-3">{["w-full", "w-full", "w-11/12", "w-2/3"].map((w, n) => <Line key={n} w={w} h="h-[1.3125rem]" />)}</LoadingArea>
);
export const DocsLoading = () => <LoadingArea label="Loading your documents" className="-mx-3 mt-2">{[...ROWS, 3].map((r) => <Row key={r} />)}</LoadingArea>;
export const CompetitorsLoading = () => (
  <LoadingArea label="Loading competitors" className="mt-1 grid grid-cols-2 gap-x-3 gap-y-2.5">
    <div className="col-span-2"><Line w="w-full" h="h-4" /><Line w="w-1/2" h="h-4" /></div>
    {[...ROWS, 3].map((r) => <div key={r} className="flex items-center gap-2"><Bar className="size-5 rounded" /><Line w="w-20" /></div>)}
  </LoadingArea>
);
export const AccountsLoading = () => <LoadingArea label="Loading your accounts" className="mt-2 flex flex-wrap gap-1.5"><Badge w="w-28" /><Badge w="w-24" /></LoadingArea>;

/* Today & agents */
export const DecisionsLoading = () => (
  <LoadingArea label="Loading your next decisions" className="mx-5 mt-5 rounded-inset bg-muted p-2">
    <div className="px-3 pb-1 pt-2"><Line w="w-32" h="h-[1.125rem]" /></div>
    {ROWS.map((r) => <Row key={r} meta />)}
  </LoadingArea>
);
export const TodayLoading = () => <LoadingArea label="Loading your tasks" className="mt-4"><BoxRows button /></LoadingArea>;
export const WeekLoading = () => <LoadingArea label="Loading the next 7 days" className="mt-4"><BoxRows /></LoadingArea>;
/** One block of two figures per source: `n` is 2 with both ads and sales. */
export const NumbersLoading = ({ n }: { n: number }) => (
  <LoadingArea label="Loading the key numbers" className="flex flex-col gap-5">
    {ROWS.slice(0, n).map((b) => (
      <div key={b} className="flex flex-col gap-2">
        <Line w="w-12" />
        <div className="grid grid-cols-2 gap-x-6">{[0, 1].map((t) => <div key={t} className="py-1"><div className="flex h-8 items-center"><Bar className="h-5 w-24" /></div><Line w="w-16" h="h-4" /></div>)}</div>
        <Line w="w-64" h="h-4" />
      </div>
    ))}
  </LoadingArea>
);
export const AgentsLoading = () => (
  <LoadingArea label="Loading your agents" className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-5">
    {Array.from({ length: 8 }, (_, n) => (
      <div key={n} className="flex flex-col items-center gap-1.5 p-1.5"><Bar className="size-12 rounded-xl" /><Line w="w-16" h="h-4" /><Line w="w-12" h="h-4" /></div>
    ))}
  </LoadingArea>
);

/* The other panels */
export const FeedLoading = () => <LoadingArea label="Loading your agents">{Array.from({ length: 6 }, (_, n) => <Row key={n} mark="size-9 rounded-inset" meta />)}</LoadingArea>;
export const ReportLoading = () => (
  <LoadingArea label="Loading your reports" className="flex flex-col gap-4">
    <div className="flex items-end justify-between gap-3"><Bar className="h-12 w-24" /><Line w="w-24" h="h-4" /></div>
    <div className="rounded-xl border border-border p-4"><Line w="w-36" h="h-4" /><div className="mt-3 grid grid-cols-4 gap-2">{[...ROWS, 3].map((r) => <Bar key={r} className="h-10 w-full" />)}</div></div>
    <div>{["w-full", "w-full", "w-2/3"].map((w, n) => <Line key={n} w={w} />)}</div>
  </LoadingArea>
);
export const IdeasLoading = () => (
  <LoadingArea label="Loading ideas">
    <div className="flex flex-col gap-2 border-b border-border px-4 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><Line w="w-56" /><div className="flex gap-2"><Control className="h-8 w-24" /><Control className="w-44" /></div></div>
      <Line w="w-16" h="h-4" />
    </div>
    <div className="flex flex-col gap-2 p-4">
      {ROWS.map((r) => (
        <div key={r} className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3">
          <Badge w="w-24" />
          <Line w="w-3/4" />
          <div><Line w="w-full" /><Line w="w-2/3" /></div>
          <div className="flex gap-2 pt-1"><Control className="h-8 w-24" /><Control className="h-8 w-24" /></div>
        </div>
      ))}
    </div>
  </LoadingArea>
);

/** A document or an agent in the side peek: its name, then its text. */
export const PeekLoading = () => (
  <LoadingArea label="Loading" className="flex flex-col gap-5 px-6 py-6">
    <div className="flex items-center gap-3"><Bar className="size-11 rounded-full" /><Two a="w-32" b="w-48" /></div>
    <div>{["w-full", "w-full", "w-11/12", "w-2/3"].map((w, n) => <Line key={n} w={w} h="h-6" />)}</div>
  </LoadingArea>
);

const Head = ({ children }: { children: ReactNode }) => <p className="text-base font-semibold">{children}</p>;

function HomeBars() {
  const numbers = [useFeatureOn("ads"), useFeatureOn("sales")].filter(Boolean).length;
  return (
    <>
      <DecisionsLoading />
      <div className="px-5 pt-6"><div className="flex h-8 items-center"><Bar className="h-5 w-48" /></div></div>
      <div className="px-5 pb-8 pt-5"><Head>Today</Head><TodayLoading /></div>
      <div className="px-5 pb-8"><Head>Next 7 days</Head><WeekLoading /></div>
      {numbers > 0 && <div className="px-5 pb-8"><Head>Performance</Head><div className="mt-4"><NumbersLoading n={numbers} /></div></div>}
      <div className="px-5 pb-10"><Head>Agents</Head><AgentsLoading /></div>
    </>
  );
}

const BODY: Record<PanelId, () => ReactNode> = {
  context: () => (
    <>
      <div className="px-5 pb-4 pt-5"><div className="flex h-[1.375rem] items-center"><Bar className="h-4 w-32" /></div><Line w="w-24" h="h-6" /><SummaryLoading /></div>
      <div className="px-5 py-4"><p className="text-section">Strategy documents</p><DocsLoading /></div>
      <div className="px-5 py-4"><p className="text-section">Competitors</p><CompetitorsLoading /></div>
      <div className="px-5 pb-6 pt-4"><p className="text-section">Accounts</p><AccountsLoading /></div>
    </>
  ),
  home: () => <HomeBars />,
  ideas: () => <IdeasLoading />,
  analytics: () => <div className="flex flex-col gap-4 p-5"><Control className="w-56" /><ReportLoading /></div>,
  feed: () => <div className="p-2"><div className="px-3 pb-1 pt-2"><Line w="w-3/4" h="h-[1.125rem]" /></div><FeedLoading /></div>,
  log: () => <div className="flex flex-col gap-1 p-4">{["w-3/4", "w-1/2", "w-2/3"].map((w) => <Line key={w} w={w} h="h-6" />)}</div>,
};

/** The whole Overview: PanelLayout's board, or one panel over its tabs on a phone. */
export function OverviewSkeleton() {
  const focus = PRESETS[0].layout;
  const { value: layout } = useStoredChoice<Layout<PanelId>>(BOARD_KEY, (raw) => (raw ? sanitize(JSON.parse(raw), [...PANEL_IDS], focus) : focus), focus);
  const one = layout.columns.flatMap((c) => c.panels).find((id) => id !== "context") ?? "context";
  return (
    <div role="status" aria-busy="true" className="h-full">
      <div aria-hidden="true" className="flex h-full min-h-0 flex-col">
        <div className="hidden h-10 shrink-0 items-center gap-4 px-4 text-meta sm:flex"><p className="text-section text-foreground">Agent activity</p><ActivityLoading /></div>
        <div className="flex min-h-0 flex-1 flex-col lg:hidden">
          <div className="min-h-0 flex-1 overflow-hidden">{BODY[one]()}</div>
          <div className="flex shrink-0 overflow-hidden border-t border-border">
            {TABS.map((id) => (
              <span key={id} className={cn("flex min-w-20 flex-1 flex-col items-center gap-0.5 border-t-2 px-2 py-2 text-xs", id === one ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground")}>{PANEL_HEAD[id].icon}{PANEL_HEAD[id].title}</span>
            ))}
          </div>
        </div>
        <div className="hidden min-h-0 flex-1 p-3 lg:flex">
          {layout.columns.map((col, n) => (
            <div key={col.id} className="flex min-h-0 min-w-0" style={{ flex: col.panels.every((p) => layout.collapsed.includes(p)) ? "0 0 15rem" : `${col.size} 1 0%` }}>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
              {col.panels.map((id) => {
                const closed = layout.collapsed.includes(id);
                const Chevron = closed ? ChevronRight : ChevronDown;
                return (
                  <div key={id} className={cn("flex min-h-0 flex-col overflow-hidden rounded-card border border-card-line bg-card", closed && "flex-none")} style={closed ? undefined : { flex: `${layout.heights?.[id] ?? 1} 1 0%` }}>
                    <div className={cn("flex h-11 shrink-0 items-center gap-2 px-3", !closed && "border-b border-border")}>
                      <GripVertical className="size-4 shrink-0 text-muted-foreground/50" />
                      <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium"><Chevron className="size-3.5" /><span className="text-muted-foreground [&_svg]:size-4">{PANEL_HEAD[id].icon}</span><span className="truncate">{PANEL_HEAD[id].title}</span></span>
                    </div>
                    {!closed && <div className="min-h-0 flex-1 overflow-hidden">{BODY[id]()}</div>}
                  </div>
                );
              })}
              </div>
              {/* The divider, inside the column's share as on the board. */}
              {n < layout.columns.length - 1 && <div className="w-3 shrink-0" />}
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading the Overview</span>
    </div>
  );
}

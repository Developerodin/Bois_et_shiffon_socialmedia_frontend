"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ActivityPickers } from "@/components/admin/activity-pickers";
import { RANGE_PRESETS } from "@/components/admin/overview-range";
import { OverviewStat } from "@/components/admin/overview-stat";
import {
  BREAKDOWNS, CREDITS_ABOUT, HEALTH_LIST, LOG_KEPT, LOG_KINDS, logColumns, PROJECTS_ABOUT, REQUEST_VIEWS, REVENUE, SECTIONS, SORT_ACTIVITY, SORT_WORKSPACES,
  SPEND_VIEWS, spendAbout, STATS, TABLES, TEST_RUNS, TRENDS, workspaceTabs,
} from "@/components/admin/page-words";
import { TabLinks } from "@/components/admin/tab-links";
import { PERIODS, SearchBox, Section, Stat, Table } from "@/components/admin/ui";
import { PlotBars } from "@/components/data/report-bars";
import { Badge, Control, Line, Two } from "@/components/settings/settings-skeletons";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { HEALTH_KEYS } from "@/shared";
import { ROWS } from "@/components/ui/skeleton-rows";

/**
 * What the console's pages show while they load, by address: their real frame and known words, grey where the data goes.
 * A page's lower parts are left out when nothing under them could move. The table is the page's own, with bars in its cells.
 */

/** A bar inside a line of text: the line keeps its height. */
const Word = ({ className }: { className: string }) => <Bar className={cn("inline-block align-middle", className)} />;

/** A row of choices, with none shown as chosen. */
const Choices = ({ options }: { options: readonly { label: string }[] }) => (
  <div className="inline-flex w-fit flex-wrap items-center gap-1 rounded-control bg-muted p-1">
    {options.map((o) => <span key={o.label} className="rounded-inset px-3 py-1 text-xs text-muted-foreground pointer-coarse:py-3.5">{o.label}</span>)}
  </div>
);

/** `two`: the first column is a name over a smaller line. */
function TableBars({ table, rows = 8, bare, two }: { table: (typeof TABLES)["top"]; rows?: number; bare?: boolean; two?: boolean }) {
  return (
    <Table
      {...table}
      bare={bare}
      rows={Array.from({ length: rows }, (_, r) =>
        table.head.map((_, c) =>
          c === 0 && two ? <Two key={c} a="w-32" b="w-44" />
          : c === 0 ? <Line key={c} w={r % 2 ? "w-24" : "w-32"} />
          : table.numeric?.includes(c) ? <div key={c} className="flex flex-col items-end"><Line w="w-10" /></div>
          : <Line key={c} w="w-20" />,
        ),
      )}
    />
  );
}

const Figure = ({ label, lines = 1 }: { label: string; lines?: number }) => (
  <OverviewStat label={label} value={<Word className="h-5 w-16" />}>
    {Array.from({ length: lines }, (_, i) => <Line key={i} w="w-36" h="h-[18px]" />)}
  </OverviewStat>
);
const SmallFigure = ({ label, hint = true }: { label: string; hint?: boolean }) => <Stat label={label} value={<Word className="h-5 w-14" />} hint={hint ? <Word className="h-2.5 w-24" /> : undefined} />;

/** DayChart's place: its drawing keeps its shape at each width; `tall` is the Overview's. */
const ChartBars = ({ tall }: { tall?: boolean }) => (
  <div className="@container flex flex-col gap-3">
    <PlotBars className={tall ? "aspect-[360/330] @xl:aspect-[720/330] @4xl:aspect-[1120/330]" : "aspect-[360/200] @xl:aspect-[720/200] @4xl:aspect-[1120/200]"} />
    <Line w="w-24" h="h-6" />
  </div>
);

/** RangeForm's place. */
const DatesBars = ({ allTime }: { allTime?: boolean }) => (
  <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
    <Choices options={[...RANGE_PRESETS.map((d) => ({ label: `${d} days` })), ...(allTime ? [{ label: "All time" }] : [])]} />
    <div className="flex flex-wrap items-end gap-3">
      {["From", "To"].map((l) => (
        <div key={l} className="flex flex-col gap-1 text-meta text-muted-foreground">
          {l}
          <Control className="w-40 justify-start" w="w-20" />
        </div>
      ))}
      <Control className="w-20" w="w-10" />
    </div>
  </div>
);

/** Platform health's rows without their words, so the card keeps its height when they arrive. */
export const HealthBars = () => (
  <div className="flex flex-col gap-3">
    <ul className={HEALTH_LIST}>
      {HEALTH_KEYS.map((key) => (
        <li key={key} className="flex flex-col gap-1 py-3">
          <div className="flex h-5.5 items-center justify-between gap-3">
            <Bar className="h-4 w-28" />
            <Badge />
          </div>
          <Line w="w-40" h="h-4.5" />
        </li>
      ))}
    </ul>
    <div className="h-4.5" />
  </div>
);

function OverviewBars({ metric }: { metric: string | null }) {
  const trend = Object.hasOwn(TRENDS, metric ?? "") ? TRENDS[metric as keyof typeof TRENDS] : TRENDS.ai;
  return (
    <>
      <DatesBars />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Figure label={STATS.overview.workspaces} />
        <Figure label={STATS.overview.users} />
        <Figure label={STATS.overview.calls} lines={2} />
        <OverviewStat {...REVENUE} />
      </div>
      <div className="grid gap-6 xl:min-h-120 xl:grid-cols-3">
        <div className="grid min-w-0 xl:col-span-2">
          <PageSection id="trend" title="Trend" description={trend.about} actions={<Choices options={Object.values(TRENDS)} />}>
            <ChartBars tall />
          </PageSection>
        </div>
        <PageSection {...SECTIONS.health}><HealthBars /></PageSection>
      </div>
      <PageSection {...SECTIONS.top}><TableBars table={TABLES.top} rows={5} bare /></PageSection>
    </>
  );
}

function SpendBars({ credits, platform, tests }: { credits: boolean; platform: boolean; tests: boolean }) {
  const pair = credits ? [BREAKDOWNS.reason, BREAKDOWNS.source] : [platform ? BREAKDOWNS.workspace : BREAKDOWNS.project, BREAKDOWNS.tier];
  return (
    <>
      <DatesBars allTime />
      <div className="flex flex-wrap items-center gap-3">
        <Choices options={SPEND_VIEWS} />
        {platform && !credits ? <Choices options={TEST_RUNS} /> : null}
      </div>
      <div className={cn("grid gap-3 sm:grid-cols-2", credits ? "xl:grid-cols-3" : "xl:grid-cols-4")}>
        {Object.values(credits ? STATS.credits : STATS.spend).map((label) => <Figure key={label} label={label} lines={credits ? 1 : 2} />)}
      </div>
      <PageSection id="trend" title={credits ? "Credits used per day" : "Spend per day"} description={credits ? CREDITS_ABOUT : spendAbout(platform, tests)}>
        <ChartBars />
      </PageSection>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        {pair.map(({ head, numeric, ...section }) => (
          <PageSection key={section.id} {...section}><TableBars table={{ head, numeric }} rows={4} bare /></PageSection>
        ))}
      </div>
    </>
  );
}

function LogsBars({ platform, log }: { platform: boolean; log: string | null }) {
  const kind = LOG_KINDS.find((k) => k.value === log) ?? LOG_KINDS[0];
  const email = kind.value === "email";
  return (
    <>
      <div className="flex flex-col gap-3">
        <Choices options={platform ? LOG_KINDS : LOG_KINDS.filter((k) => k.value !== "email")} />
        {platform ? <ActivityPickers options={{ workspaces: [] }} workspace={!email} person={kind.value !== "jobs"} personLabel={email ? "Sent to" : undefined} /> : null}
        <p className="max-w-prose text-sm text-muted-foreground">
          {kind.about} {kind.kept ?? LOG_KEPT} <Bar>1 entry, last 30 days, newest first, 50 a page; hover a time for the exact moment (UTC).</Bar>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Choices options={PERIODS} />
          <Bar className="h-8 w-48 rounded-control" />
          {kind.value === "calls" && platform ? <Choices options={TEST_RUNS} /> : null}
        </div>
      </div>
      <TableBars table={logColumns(kind.value, platform)} rows={12} />
    </>
  );
}

const PersonBars = () => (
  <>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {Object.values(STATS.person).map((label) => <SmallFigure key={label} label={label} hint={label !== STATS.person.runs} />)}
    </div>
    <PageSection id="account" title="Account" description={<Line w="w-96" h="h-[21px]" />} actions={<Control className="w-28" w="w-16" />} />
    <Section {...SECTIONS.personWorkspaces}>
      <div className="flex flex-col gap-4">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
              <Two a="w-32" b="w-36" />
              <Badge w="w-20" />
            </div>
            <div className="px-4 py-2.5"><Line w="w-56" h="h-4" /></div>
          </div>
        ))}
      </div>
    </Section>
  </>
);

const PlansBars = () => (
  <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {ROWS.map((i) => (
        <div key={i} className="flex min-w-0 flex-col gap-1 rounded-card border border-card-line bg-card px-5 py-4">
          <Line w="w-20" h="h-[21px]" />
          <p className="text-page"><Word className="h-5 w-12" /></p>
          <Line w="w-40" h="h-[18px]" />
        </div>
      ))}
    </div>
    <PageSection {...SECTIONS.plans}><TableBars table={TABLES.plans} bare /></PageSection>
  </>
);

const RequestsBars = ({ open }: { open: boolean }) => (
  <>
    <Choices options={REQUEST_VIEWS} />
    <div className="flex flex-col gap-4">
      {ROWS.map((i) => (
        <div key={i} className="flex flex-col gap-4 rounded-card border border-card-line bg-card px-5 py-4">
          <div className="flex items-start justify-between gap-6">
            <Two a="w-32" b="w-44" />
            <Line w="w-16" h="h-4" />
          </div>
          <Line w="w-64" h="h-4" />
          <div>
            <Line w="w-full max-w-prose" />
            <Line w="w-72" />
          </div>
          {open ? <div className="flex gap-2"><Control className="w-24" w="w-14" /><Control className="w-28" w="w-16" /></div> : <Line w="w-40" h="h-4" />}
        </div>
      ))}
    </div>
  </>
);

const Labelled = ({ w }: { w: string }) => (
  <div className="flex flex-col gap-1.5">
    <Line w={w} />
    <Control className="justify-start" w="w-28" />
  </div>
);

/** The AI models' two cards (AiModelsTab). */
const ModelsBars = () => (
  <div className="flex flex-col gap-6">
    <PageSection {...SECTIONS.tiers}>
      <ul className="-mx-5 -my-4 divide-y divide-border">
        {ROWS.map((i) => (
          <li key={i} className="flex flex-col gap-3 px-5 py-4">
            <div>
              <Line w="w-16" h="h-6" />
              <div className="mt-0.5"><Line w="w-96" h="h-4" /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Labelled w="w-12" />
              <Labelled w="w-64" />
              <Control className="w-16" w="w-8" />
            </div>
          </li>
        ))}
      </ul>
    </PageSection>
    <PageSection {...SECTIONS.models} actions={<Control className="h-8 w-28" w="w-16" />}>
      <ul className="-mx-5 -my-4 divide-y divide-border">
        {[...ROWS, 3, 4].map((i) => (
          <li key={i} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div className="min-w-0">
              <Line w="w-40" />
              <div className="mt-0.5"><Line w="w-48" h="h-4" /></div>
            </div>
            <div className="flex h-9 items-center gap-2"><Badge w="w-20" /><Bar className="w-14" /></div>
          </li>
        ))}
      </ul>
    </PageSection>
  </div>
);
export const ModelsLoading = () => <LoadingArea label="Loading AI models"><ModelsBars /></LoadingArea>;

/** The currencies' card (CurrencyRates): one currency, then the row for another. */
const RatesBars = () => (
  <PageSection {...SECTIONS.rates} className="flex flex-col gap-6">
    <ul className="-mx-5 divide-y divide-border">
      {[true, false].map((listed) => (
        <li key={String(listed)} className="flex flex-col gap-3 px-5 py-4">
          <div className="flex h-6 items-center gap-2">
            <Bar className={listed ? "w-10" : "w-32"} />
            {listed ? <Bar className="w-52" /> : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end">
            {listed ? null : <Labelled w="w-24" />}
            <Labelled w="w-20" />
            <Labelled w="w-10" />
            <Control className={cn("w-24", listed && "sm:col-start-4")} w="w-12" />
          </div>
          {listed ? <Line w="w-20" /> : null}
        </li>
      ))}
    </ul>
  </PageSection>
);
export const RatesLoading = () => <LoadingArea label="Loading currency rates"><RatesBars /></LoadingArea>;

const WorkspaceBars = () => (
  <>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {Object.values(STATS.workspace).map((label) => <SmallFigure key={label} label={label} />)}
    </div>
    <PageSection id="plan" title="Plan" actions={<Control className="h-8 w-28" w="w-16" />}>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        {[...ROWS, 3].map((i) => (
          <div key={i} className="min-w-0">
            <Line w="w-24" h="h-[18px]" />
            <div className="mt-1"><Line w="w-32" /></div>
          </div>
        ))}
      </div>
    </PageSection>
    <PageSection {...SECTIONS.workspaceTrend}><ChartBars /></PageSection>
    <Section {...SECTIONS.latest}><TableBars table={logColumns("audit")} /></Section>
  </>
);

/** One workspace's tab, by the last part of its address. */
function tabBars(tab: string | undefined, q: URLSearchParams): ReactNode {
  switch (tab) {
    case undefined: return <WorkspaceBars />;
    case "people": return <Section {...SECTIONS.members}><TableBars table={TABLES.members} rows={5} two /></Section>;
    case "projects": return <Section id="projects" title="Projects" description={PROJECTS_ABOUT}><TableBars table={TABLES.projects} rows={3} /></Section>;
    case "roles": return <Section {...SECTIONS.roles}><TableBars table={TABLES.roles} rows={6} two /></Section>;
    case "spend": return <SpendBars credits={q.get("view") === "credits"} platform={false} tests={false} />;
    case "logs": return <LogsBars platform={false} log={q.get("log")} />;
    default: return null;
  }
}

const TOP_PAGES: Record<string, { title: string; bars: (q: URLSearchParams) => ReactNode }> = {
  "": { title: "Overview", bars: (q) => <OverviewBars metric={q.get("metric")} /> },
  people: {
    title: "People",
    bars: (q) => (
      <>
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox placeholder="Search by name or email" value={q.get("q") ?? undefined} />
          <ActivityPickers options={{ workspaces: [] }} person={false} />
        </div>
        <TableBars table={TABLES.people} two />
      </>
    ),
  },
  activity: {
    title: "Activity",
    bars: (q) => (
      <>
        <div className="flex flex-col gap-3">
          <ActivityPickers who={q.get("who") ?? undefined} options={{ workspaces: [] }} />
          <div className="flex flex-wrap items-center gap-3">
            <Choices options={PERIODS} />
            <Choices options={SORT_ACTIVITY} />
          </div>
        </div>
        <TableBars table={TABLES.activity} rows={12} />
      </>
    ),
  },
  workspaces: {
    title: "Workspaces",
    bars: (q) => (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SearchBox placeholder="Search by name or owner email" value={q.get("q") ?? undefined} />
          <Choices options={SORT_WORKSPACES} />
        </div>
        <TableBars table={TABLES.workspaces} two />
      </>
    ),
  },
  plans: { title: "Plans & Billing", bars: () => <PlansBars /> },
  requests: { title: "Requests", bars: (q) => <RequestsBars open={q.get("status") !== "resolved"} /> },
  spend: { title: "Usage & Spend", bars: (q) => <SpendBars credits={q.get("view") === "credits"} platform tests={q.get("tests") === "1"} /> },
  logs: { title: "Logs", bars: (q) => <LogsBars platform log={q.get("log")} /> },
  models: { title: "AI Models", bars: () => <ModelsBars /> },
  rates: { title: "Currency rates", bars: () => <RatesBars /> },
};

/** `inert`: the real links and fields drawn in a skeleton take no focus or typing. */
const Area = ({ label, children }: { label: string; children: ReactNode }) => (
  <LoadingArea label={label}>
    <div inert className="flex flex-col gap-6">{children}</div>
  </LoadingArea>
);

/** Inside the workspace's layout, whose header and tabs stay put while a tab loads. */
export function WorkspaceTabLoading() {
  const tab = usePathname().split("/")[4];
  const q = useSearchParams();
  return <Area label="Loading workspace">{tabBars(tab, q)}</Area>;
}

/** The console's route loading, by address. */
export function AdminLoading() {
  const path = usePathname();
  const q = useSearchParams();
  const [, , page = "", id] = path.split("/");
  if (page === "workspaces" && id) {
    return (
      <>
        <PageHeader title="Workspace" crumbs={[{ href: "/admin/workspaces", label: "Workspaces" }]} />
        <div className="-mt-4 flex flex-col gap-6">
          <TabLinks label="Workspace" tabs={workspaceTabs(`/admin/workspaces/${id}`)} />
          <WorkspaceTabLoading />
        </div>
      </>
    );
  }
  if (page === "people" && id) {
    return (
      <>
        <PageHeader title="Person" crumbs={[{ href: "/admin/people", label: "People" }]} />
        <Area label="Loading person"><PersonBars /></Area>
      </>
    );
  }
  if (page === "activity" && id) {
    return (
      <>
        <PageHeader title="Person activity" crumbs={[{ href: "/admin/activity", label: "Activity" }]} />
        <Area label="Loading activity">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {Object.values(STATS.personActivity).map((label) => <SmallFigure key={label} label={label} />)}
          </div>
          <div className="flex flex-col items-start gap-3">
            <ActivityPickers options={{ workspaces: [] }} person={false} noWorkspace />
            <Choices options={PERIODS} />
          </div>
          <TableBars table={TABLES.timeline} rows={12} />
        </Area>
      </>
    );
  }
  if (!Object.hasOwn(TOP_PAGES, page)) return <PageSkeleton />;
  const { title, bars } = TOP_PAGES[page];
  return (
    <>
      <PageHeader eyebrow="Platform admin" title={title} />
      <Area label={`Loading ${title === "AI Models" ? title : title.toLowerCase()}`}>{bars(q)}</Area>
    </>
  );
}

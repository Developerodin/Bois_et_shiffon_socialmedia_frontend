"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { MonthLoading } from "@/components/calendar/calendar-skeletons";
import { Strip } from "@/components/data/report-bars";
import { Badge, Control, Line } from "@/components/settings/settings-skeletons";
import { useFeatureOn } from "@/components/shell/features";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import { PageHeader } from "@/components/ui/page-header";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { DraftCard } from "@/components/workspace/draft-card";
import { zoneMonth } from "@/lib/calendar-month";
import { navFor } from "@/lib/nav";
import { TONE_DOT } from "@/lib/status";
import { cn } from "@/lib/utils";
import { areaParam, areaTabs, BOARD_COLUMNS, readSaved, SOURCE_TABS, STATUS_LABEL, TASK_LEGEND, TASK_LIST_VIEWS, TASKS_VIEW_KEY, type TaskListView } from "@/components/tasks/task-views";
import { ROWS } from "@/components/ui/skeleton-rows";

/**
 * What tasks and projects show while they load: the page's real frame and known words, with grey bars where its data
 * goes. The routes (loading.tsx) and each part's own load draw the same parts, so nothing moves between them. `edit`:
 * the viewer has tasks.manage; the routes don't know yet and take it as yes.
 */

/** The words and shapes known before the data, shared by each part and its skeleton. */
export const LAYOUTS = [
  { value: "list", label: "List" },
  { value: "board", label: "Board" },
  { value: "calendar", label: "Calendar" },
] as const;
export const TASK_HEADS = ["Title", "Areas", "Owner", "Due", "Priority", "Status", "Project"] as const;
export const th = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";
export const td = "px-3 py-3 align-top";
export const check = "flex size-4 items-center justify-center pointer-coarse:size-11";
export const LIST_CARD = "rounded-card border border-card-line bg-card px-5 py-2";
export const BOARD_GRID = "grid gap-3 md:grid-cols-2 xl:grid-cols-4";
export const BOARD_COLUMN = "flex min-h-40 flex-col gap-2 rounded-card border border-card-line bg-card p-3";
export const BOARD_CARD = "flex flex-col gap-2 rounded-xl border border-border bg-background p-3";
export const CALENDAR_CARD = "@container/cal flex min-h-[36rem] flex-col rounded-card border border-card-line bg-card";
export const CALENDAR_BAR = "flex flex-wrap items-center gap-1 border-b border-border px-4 py-2 @max-[640px]/cal:px-2";
export const PROJECT_FILTERS = [
  { value: "", label: "Current" },
  { value: "ARCHIVED", label: "Archived" },
] as const;
export const PROJECT_ROW = "grid gap-2 border-b border-border py-3 last:border-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(10rem,1fr)] sm:items-center sm:gap-4";
export const PROJECT_CARD = "flex min-w-0 flex-col gap-3 rounded-card border border-card-line bg-card px-4 py-3";
export const PROJECT_FACTS = "grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5";
export const PROJECT_COLUMNS = "grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)] 2xl:grid-cols-[minmax(0,3fr)_minmax(20rem,1fr)]";
export const PROJECT_TASK_VIEWS = [
  { value: "open", label: "Open" },
  { value: "done", label: "Done (30 days)" },
] as const;
export const projectsCrumbs = () => [{ href: "/tasks", label: navFor("/tasks").title }, { label: navFor("/projects").title }];
export const projectCrumbs = () => [{ href: "/projects", label: navFor("/projects").title }];

const words = (options: readonly { label: string }[]) => options.map((o) => o.label);

export const BoardNote = () => <p className="-mt-2 text-xs text-muted-foreground">The board shows every open task and the last 30 days&rsquo; done ones.</p>;

/** Under the calendar's month: what each colour means, in words (a dot and its label), and where the undated tasks are. */
export const CalendarNotes = ({ view }: { view: TaskListView }) => (
  <div className="flex flex-col gap-1 border-t border-border pt-2 text-xs text-muted-foreground @max-[640px]/cal:px-2">
    <ul aria-label="Status colours" className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {TASK_LEGEND.map(([tone, label]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_DOT[tone])} />
          {label}
        </li>
      ))}
    </ul>
    <p>Tasks without a due day are in the List.{view === "done" ? " Done shows tasks finished in the last 30 days." : ""}</p>
  </div>
);

/** The list's table. `assign`: each row has a tick and an owner picker. */
function TableBars({ assign }: { assign: boolean }) {
  return (
    <div className="overflow-hidden">
      <table className="w-full min-w-[48rem] text-sm">
        <thead>
          <tr className="border-b border-border">
            {assign ? <th className={`${th} w-px pr-0`}><span className={check} /></th> : null}
            {TASK_HEADS.map((h) => <th key={h} className={th}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {[...ROWS, 3, 4].map((r) => (
            <tr key={r} className="border-b border-border last:border-0">
              {assign ? <td className={`${td} pr-0`}><span className={check}><Bar className="size-4" /></span></td> : null}
              <td className={td}><Line w={r % 2 ? "w-40" : "w-56"} /></td>
              <td className={td}><Line w="w-16" /></td>
              <td className={td}>{assign ? <Control className="h-8 w-32" w="w-16" /> : <Line w="w-20" />}</td>
              <td className={td}><Line w="w-12" /></td>
              <td className={td}><Line w="w-12" /></td>
              <td className={td}><Badge /></td>
              <td className={td}><Line w="w-20" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export const TaskListLoading = ({ assign = false }: { assign?: boolean }) => <LoadingArea label="Loading tasks"><TableBars assign={assign} /></LoadingArea>;

/** How many tasks each column has isn't known: two. */
export const TaskBoardLoading = () => (
  <LoadingArea label="Loading tasks" className={BOARD_GRID}>
    {BOARD_COLUMNS.map((col) => (
      <div key={col} className={BOARD_COLUMN}>
        <p className="flex items-center gap-1.5 px-1 text-sm font-medium">{STATUS_LABEL[col]} <Bar className="w-5" /></p>
        {[0, 1].map((r) => (
          <div key={r} className={BOARD_CARD}>
            <Line w={r ? "w-1/2" : "w-3/4"} />
            <Line w="w-32" h="h-4" />
            <Control className="h-8 justify-start" w="w-14" />
          </div>
        ))}
      </div>
    ))}
  </LoadingArea>
);

/** The month's grid, inside the calendar's own box. */
export const TaskMonthLoading = ({ month }: { month: { y: number; m: number } }) => <MonthLoading month={month} label="Loading tasks" legend={false} />;

/** /tasks' loading state: the area in the address, then the view and layout this browser keeps, as TasksPage reads them. */
export function TasksLoading() {
  const q = useSearchParams();
  const tabs = areaTabs(useFeatureOn("crm"));
  const { value: saved } = useStoredChoice(TASKS_VIEW_KEY, (raw) => readSaved(raw), readSaved(null));
  const linked = TASK_LIST_VIEWS.find((v) => v.value === q.get("view"))?.value;
  const layout = linked && saved.layout === "calendar" ? "list" : saved.layout;
  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader
        title={navFor("/tasks").title}
        actions={<div aria-hidden="true" className="flex flex-wrap items-center gap-2"><Control className="h-8 w-18" /><Control className="h-8 w-25" w="w-16" /></div>}
      />
      <div aria-hidden="true" className="flex flex-wrap items-center gap-3">
        <Strip words={words(tabs)} />
        {areaParam(q.get("area")) === "seo" ? <Strip words={words(SOURCE_TABS)} /> : null}
        {layout === "board" ? null : <div className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">View</span><Control className="w-37" w="w-16" /></div>}
        <div className="sm:ml-auto"><Strip words={words(LAYOUTS)} /></div>
      </div>
      {layout === "board" ? (
        <>
          <BoardNote />
          <TaskBoardLoading />
        </>
      ) : layout === "calendar" ? (
        <div className={CALENDAR_CARD}>
          <div aria-hidden="true" className={CALENDAR_BAR}>
            <div className="mx-1 mr-auto @min-[900px]/cal:mr-0 @min-[900px]/cal:min-w-40"><Line w="w-28" h="h-6" /></div>
            <Control className="h-8 w-8 border-transparent" />
            <Control className="h-8 w-8 border-transparent" />
            <Control className="h-8 w-16" />
          </div>
          <div className="flex flex-1 flex-col gap-1.5 px-4 pt-2 pb-1.5 @max-[640px]/cal:px-1">
            {/* The brand's month once its zone is read: UTC here. */}
            <TaskMonthLoading month={zoneMonth(new Date(), "UTC")} />
            <CalendarNotes view={saved.view} />
          </div>
        </div>
      ) : (
        <div className={LIST_CARD}><TaskListLoading assign /></div>
      )}
    </div>
  );
}

const ProgressBars = () => (
  <div className="flex min-w-0 flex-col gap-1">
    <Bar className="h-2 w-full rounded-full" />
    <Line w="w-16" h="h-4" />
  </div>
);

/** /projects' list. */
export const ProjectListLoading = () => (
  <LoadingArea label="Loading projects" className="flex flex-col">
    {ROWS.map((r) => (
      <div key={r} className={PROJECT_ROW}>
        <div className="flex flex-col gap-1"><Line w="w-48" h="h-6" /><Line w="w-36" h="h-4" /></div>
        <Badge />
        <ProgressBars />
      </div>
    ))}
  </LoadingArea>
);

/** One project's facts, tasks and milestones, under its crumbs. */
export function ProjectSkeleton({ edit = true }: { edit?: boolean }) {
  return (
    <LoadingArea label="Loading project" className="flex flex-col gap-4">
      <div className={PROJECT_CARD}>
        <div className={PROJECT_FACTS}>
          {["Owner", "Status", "Starts", "Due", "Campaign"].map((term) => (
            <div key={term} className="flex flex-col gap-1">
              <p className="text-xs text-muted-foreground">{term}</p>
              {edit ? <Control className="justify-start" w="w-20" /> : <Line w="w-20" />}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="min-w-40 flex-1"><ProgressBars /></div>
          <div className="flex flex-wrap gap-1.5">{BOARD_COLUMNS.map((s) => <Badge key={s} w="w-20" />)}</div>
          {edit ? <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Bar className="h-6 w-11 rounded-full" /><Line w="w-28" /><Line w="w-60" h="h-4" /></div> : null}
        </div>
      </div>
      <div className={PROJECT_COLUMNS}>
        <div className={PROJECT_CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base font-medium">Tasks</p>
            <div className="flex flex-wrap items-center gap-2">
              <Strip words={words(PROJECT_TASK_VIEWS)} />
              {edit ? <Control className="h-8 w-25" w="w-16" /> : null}
            </div>
          </div>
          <TableBars assign={false} />
        </div>
        <div className={PROJECT_CARD}>
          <p className="text-base font-medium">Milestones</p>
          <div className="flex flex-col">
            {ROWS.map((r) => (
              <div key={r} className="flex items-center gap-2 border-b border-border py-1 last:border-0">
                <Bar className="size-4" />
                <div className="min-w-0 flex-1"><Line w="w-32" h={edit ? "h-8" : "h-5"} /></div>
                <Line w="w-12" h="h-4" />
              </div>
            ))}
          </div>
          {edit ? <div className="flex flex-wrap gap-2"><Control className="min-w-0 flex-1 basis-48 justify-start" w="w-24" /><Control className="min-w-0 flex-1 basis-36 justify-start" w="w-20" /><Control className="h-8 w-13" w="w-6" /></div> : null}
        </div>
      </div>
    </LoadingArea>
  );
}

/** /projects' and /projects/:id's loading state: one loading.tsx serves both. */
export function ProjectsLoading() {
  if (usePathname() !== "/projects") {
    return (
      <div className="flex w-full flex-col gap-4">
        <PageHeader title={navFor("/projects").title} crumbs={projectCrumbs()} />
        <ProjectSkeleton />
      </div>
    );
  }
  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader title={navFor("/projects").title} crumbs={projectsCrumbs()} />
      <div aria-hidden="true" className="flex flex-wrap gap-2">
        <Control className="min-w-0 flex-1 basis-60 justify-start sm:max-w-md" w="w-32" />
        <Control className="h-8 w-24" w="w-16" />
      </div>
      <Strip words={words(PROJECT_FILTERS)} />
      <div className={LIST_CARD}><ProjectListLoading /></div>
    </div>
  );
}

const Labelled = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm font-medium">{label}</p>
    {children}
  </div>
);

/** An open task in the side peek, under its agent's name: the fields to edit, or the facts. */
export function TaskSkeleton({ edit }: { edit: boolean }) {
  return (
    <LoadingArea label="Loading task">
      <DraftCard kind="Task" title={edit ? null : <Line w="w-56" h="h-7" />} aside={<Badge />}>
        {edit ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2"><Control className="h-11 w-24" /><Control className="h-11 w-36" w="w-20" /></div>
            <Labelled label="Title"><Control className="justify-start" w="w-56" /></Labelled>
            <Labelled label="Description"><Control className="h-24 justify-start" w="w-40" /></Labelled>
            <Labelled label="Areas"><Line w="w-64" /></Labelled>
            <div className="grid gap-4 sm:grid-cols-2">
              {["Priority", "Due", "Owner", "Reviewer"].map((l) => <Labelled key={l} label={l}><Control className="justify-start" w="w-20" /></Labelled>)}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            {["Owner", "Reviewer", "Due", "Priority", "Areas", "Project"].map((l) => (
              <div key={l} className="flex gap-3"><p className="w-24 shrink-0 text-muted-foreground">{l}</p><Line w="w-28" /></div>
            ))}
          </div>
        )}
      </DraftCard>
    </LoadingArea>
  );
}

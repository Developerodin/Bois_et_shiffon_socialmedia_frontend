"use client";

import { useCallback, useId, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { TaskDto } from "@/shared";
import { CalendarCard, DayRow, MonthGrid } from "@/components/calendar/month-grid";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { LoadFailed } from "@/components/ui/load-failed";
import { useReveal } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { useTaskHref, useTasksChanged } from "@/components/tasks/task-list";
import { CALENDAR_BAR, CALENDAR_CARD, CalendarNotes, TaskMonthLoading } from "@/components/tasks/tasks-skeletons";
import { AREA_LABEL, ownerLabel, STATUS_LABEL, taskTone, tasksQuery, type AreaParam, type SourceParam, type TaskListView } from "@/components/tasks/task-views";
import { dayKey, groupByDay, monthGrid, zoneMonth, type CardForm, type Noun } from "@/lib/calendar-month";
import type { TaskPage } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import { navigate } from "@/lib/workspace-view";
import { zoneDay } from "@/lib/zoned-time";

const TASK_NOUN: Noun = ["task", "tasks"];
const pickPage = (d: TaskPage) => d;
const taskId = (t: TaskDto) => t.id;
const statusText = (t: TaskDto) => (t.blockedReason ? `${STATUS_LABEL[t.status] ?? t.status}, blocked` : (STATUS_LABEL[t.status] ?? t.status));
const taskSummary = (t: TaskDto) => ({ title: t.title, time: null, status: statusText(t) });

/**
 * /tasks as a month: each task on its due day (the brand's calendar day, `dueOn` as it is, so no time zone moves it),
 * for the same View, Area and Report as the list, one read of the shown grid's days (up to 200 tasks). A task opens in
 * the page's side peek (`?task=`), and the open one is marked. Tasks without a due day aren't here; the List has them.
 * ponytail: no drag to reschedule (the due day is changed in the peek), no week view.
 */
export function TaskCalendar({ base, view, area, source }: { base: string; view: TaskListView; area: AreaParam; source?: SourceParam }) {
  const router = useRouter();
  const pathname = usePathname();
  const taskHref = useTaskHref();
  const selectedId = useSearchParams().get("task");
  // Today is the brand's (the viewer's while its zone is read): the month shown follows it until one is picked.
  const { zones } = useBrandTimes(base);
  const [picked, setPicked] = useState<{ y: number; m: number } | null>(null);
  // Memoised: MonthGrid closes its day popover when `month` changes identity.
  const month = useMemo(() => picked ?? zoneMonth(new Date(), zones.brand), [picked, zones.brand]);
  const today = zoneDay(new Date(), zones.brand);
  const showMonth = (y: number, m: number) => setPicked({ y: new Date(y, m, 1).getFullYear(), m: new Date(y, m, 1).getMonth() });
  const headId = useId();
  const grid = useMemo(() => monthGrid(month.y, month.m), [month]);
  const query = tasksQuery({ view, area, source, dueFrom: dayKey(grid[0]), dueTo: dayKey(grid[grid.length - 1]) });
  const { data, failed, reload } = useJob(`${base}/${query}`, { pick: pickPage, intervals: JOB_INTERVALS.tasks });
  const reveal = useReveal(!data);
  useTasksChanged(reload);
  const byDay = useMemo(() => groupByDay(data?.tasks ?? [], (t) => t.dueOn), [data]);
  const open = useCallback((id: string) => navigate(router, taskHref(id), pathname), [router, taskHref, pathname]);

  return (
    <section aria-label="Task calendar" className={CALENDAR_CARD}>
      <div className={CALENDAR_BAR}>
        <h2 id={headId} aria-live="polite" className="mx-1 mr-auto text-base font-semibold tracking-tight tabular-nums @min-[900px]/cal:mr-0 @min-[900px]/cal:min-w-40">
          {new Date(month.y, month.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </h2>
        <Button size="sm" variant="ghost" className="w-8 px-0 pointer-coarse:w-11" aria-label="Previous month" onClick={() => showMonth(month.y, month.m - 1)}>
          <ChevronLeft aria-hidden className="size-4" />
        </Button>
        <Button size="sm" variant="ghost" className="w-8 px-0 pointer-coarse:w-11" aria-label="Next month" onClick={() => showMonth(month.y, month.m + 1)}>
          <ChevronRight aria-hidden className="size-4" />
        </Button>
        <Button size="sm" variant="outline" onClick={() => setPicked(zoneMonth(new Date(), zones.brand))}>
          Today
        </Button>
      </div>
      <MonthGrid
        month={month}
        today={today}
        headId={headId}
        byDay={byDay}
        idOf={taskId}
        selectedId={selectedId}
        onOpen={open}
        card={(t, form, selected) => <TaskCard task={t} form={form} selected={selected} onOpen={open} />}
        dayList={(tasks, onPick) => <DayTasks tasks={tasks} onPick={onPick} />}
        summary={taskSummary}
        tone={taskTone}
        noun={TASK_NOUN}
        emptyMonth="Nothing due this month"
        loaded={!!data}
        gate={(children) =>
          data ? (
            // The same column as the grid's own box around it, so the weeks keep their height; narrow, the legend follows the days.
            <div className={cn("flex flex-col gap-1.5 @min-[640px]/cal:flex-1", reveal)}>
              {children}
              {failed ? (
                <p role="status" className="text-xs text-muted-foreground">
                  Couldn&rsquo;t refresh. Showing the last update.
                </p>
              ) : null}
            </div>
          ) : failed ? (
            <LoadFailed what="this month's tasks" onRetry={reload} className="py-4" />
          ) : (
            <TaskMonthLoading month={month} />
          )
        }
        notes={data?.nextCursor ? <p className="text-xs text-muted-foreground">Showing the first 200 tasks of this month. The list shows them all.</p> : null}
        footer={<CalendarNotes view={view} />}
      />
    </section>
  );
}

/** One task as a month card (CalendarCard): the owner small above the title when stacked, the title alone on one line. */
function TaskCard({ task, form, selected, onOpen }: { task: TaskDto; form: CardForm; selected: boolean; onOpen: (id: string) => void }) {
  const owner = ownerLabel(task.owner, task.ownerRole);
  return (
    <CalendarCard
      form={form}
      tone={taskTone(task)}
      selected={selected}
      about={`${task.title} · ${statusText(task)} · ${owner}`}
      onClick={() => onOpen(task.id)}
      top={
        <span aria-hidden className="min-w-0 truncate text-xs leading-3 text-muted-foreground">
          {owner}
        </span>
      }
      title={task.title}
    />
  );
}

/** A day's tasks, each a row (owner and areas, status, title) that opens the task: the day popover's list and the narrow month's agenda. */
function DayTasks({ tasks, onPick }: { tasks: TaskDto[]; onPick: (id: string) => void }) {
  return (
    <ul className="flex flex-col">
      {tasks.map((t) => (
        <DayRow
          key={t.id}
          onClick={() => onPick(t.id)}
          meta={
            <span className="block truncate">
              {ownerLabel(t.owner, t.ownerRole)}
              {t.areas.length ? ` · ${t.areas.map((a) => AREA_LABEL[a] ?? a).join(", ")}` : ""}
            </span>
          }
          status={
            <span className="flex shrink-0 items-center gap-1">
              {t.blockedReason ? <StatusBadge quiet status="BLOCKED">Blocked</StatusBadge> : null}
              <StatusBadge quiet status={t.status}>{STATUS_LABEL[t.status] ?? t.status}</StatusBadge>
            </span>
          }
          title={t.title}
        />
      ))}
    </ul>
  );
}

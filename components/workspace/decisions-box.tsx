"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, Compass, ListChecks, type LucideIcon } from "lucide-react";
import { ListRow } from "@/components/ui/list-row";
import type { ContentItem, Opportunity } from "@/components/workspace/content-panels";
import { useReveal } from "@/components/ui/skeleton";
import { DecisionsLoading } from "@/components/workspace/overview-skeletons";
import { todayTasksUrl } from "@/components/workspace/page-reads";
import { JOB_INTERVALS, useBrandData, useJob } from "@/components/workspace/use-job";
import { calendarHref, isAwaiting, isBlocked, isOverdue } from "@/lib/calendar-filter";
import { isNewRecommended } from "@/lib/ideas-filter";
import { cn } from "@/lib/utils";
import type { PanelId, View } from "@/lib/workspace-view";
import type { TaskDto, TodayDto } from "@/shared";

const MAX_SHOWN = 3;

// Module-level, so a render doesn't restart the polls. The Overview already polls all three URLs: no request is added.
const pickPosts = (d: { items: ContentItem[] }) => d.items;
const pickIdeas = (d: { opportunities: Opportunity[] }) => d.opportunities;
const pickApprovals = (d: TodayDto) => d.approvals.tasks;

export type Decision = { key: string; icon: LucideIcon; title: string; why: string; open: { view: View } | { panel: PanelId } };
type Post = Pick<ContentItem, "id" | "title" | "status" | "scheduledFor" | "publishIssue" | "byHand" | "latest">;

/**
 * What waits for this person, most pressing first: posts that didn't go out, posts to approve (content.approve), tasks to review
 * (`tasksOn`: the flag and tasks.read), blocked then overdue posts (as Today counts them), and new ideas (content.create,
 * who can decide on them). A post that didn't go out counts as blocked in Today, so it is set aside with those. A post shows once, under its first reason. A kind whose row was set aside in Today
 * ("Not now": `isAside`, by the row's id there) is left out here too; tasks have no such row.
 */
function allDecisions({ posts, tasks, ideas, perms, tasksOn, isAside, now }: { posts: Post[] | null; tasks: Pick<TaskDto, "id" | "title">[] | null; ideas: Pick<Opportunity, "status" | "decision">[] | null; perms: readonly string[]; tasksOn: boolean; isAside: (todayId: string) => boolean; now: Date }): Decision[] {
  const at = (p: Post) => (p.scheduledFor ? Date.parse(p.scheduledFor) : Infinity);
  // Soonest date first, undated last (two undated ones: Infinity - Infinity is NaN, so compare instead).
  const dated = [...(posts ?? [])].sort((a, b) => (at(a) === at(b) ? 0 : at(a) < at(b) ? -1 : 1));
  const seen = new Set<string>();
  const postsWhere = (test: (p: Post) => boolean, why: string): Decision[] =>
    dated.filter((p) => !seen.has(p.id) && test(p)).map((p) => {
      seen.add(p.id);
      return { key: `post-${p.id}`, icon: CalendarDays, title: p.title, why, open: { view: { kind: "content", id: p.id } } };
    });
  const failed = isAside("need-blocked") ? [] : [...postsWhere((p) => p.publishIssue === "FAILED", "Didn't go out"), ...postsWhere((p) => p.publishIssue === "CHECK", "Check whether it went out")];
  const approvals = perms.includes("content.approve") && !isAside("approve") ? postsWhere(isAwaiting, "Post waiting for approval") : [];
  const reviews = tasksOn ? (tasks ?? []).map((t): Decision => ({ key: `task-${t.id}`, icon: ListChecks, title: t.title, why: "Task waiting for your review", open: { view: { kind: "task", id: t.id } } })) : [];
  const blocked = isAside("need-blocked") ? [] : postsWhere((p) => isBlocked(p), "Post stuck on a problem");
  const overdue = isAside("need-overdue") ? [] : postsWhere((p) => isOverdue(p, now), "Post past its date");
  const fresh = perms.includes("content.create") && !isAside("ideas") ? (ideas ?? []).filter(isNewRecommended).length : 0;
  const toDecide: Decision[] = fresh ? [{ key: "ideas", icon: Compass, title: "Decide on new post ideas", why: `${fresh} recommended`, open: { panel: "ideas" } }] : [];
  return [...failed, ...approvals, ...reviews, ...blocked, ...overdue, ...toDecide];
}

/** The first three decisions (allDecisions). */
export const nextDecisions = (from: Parameters<typeof allDecisions>[0]): Decision[] => allDecisions(from).slice(0, MAX_SHOWN);
/** How many posts wait beyond those three. Not tasks or ideas: the line leads to the calendar, which has neither. */
export const morePosts = (from: Parameters<typeof allDecisions>[0]): number => allDecisions(from).slice(MAX_SHOWN).filter((d) => d.icon === CalendarDays).length;

type Open = { onOpen: (v: View) => void; onShowPanel: (id: PanelId) => void };

/** "Your next decisions", at the top of Today & agents. Its place is held until each list has answered or failed; nothing at all when nothing waits. */
export function DecisionsBox({ base, perms, tasksOn, isAside, ...open }: { base: string; perms: readonly string[]; tasksOn: boolean; isAside: (todayId: string) => boolean } & Open) {
  const posts = useBrandData(base, "content", pickPosts as (d: never) => ContentItem[]);
  const ideas = useBrandData(base, "opportunities", pickIdeas as (d: never) => Opportunity[]);
  const tasks = useJob(todayTasksUrl(base), { pick: pickApprovals as (d: never) => TaskDto[], intervals: JOB_INTERVALS.tasks, off: !tasksOn });
  const loading = [posts, ideas, ...(tasksOn ? [tasks] : [])].some((q) => q.data == null && !q.failed);
  // Once only: a list read again after it failed leaves the decisions that show.
  const [settled, setSettled] = useState(!loading);
  if (!settled && !loading) setSettled(true);
  const reveal = useReveal(!settled);
  if (!settled) return <DecisionsLoading />;
  const from = { posts: posts.data, tasks: tasks.data, ideas: ideas.data, perms, tasksOn, isAside, now: new Date() };
  return <DecisionsList decisions={nextDecisions(from)} more={morePosts(from)} className={reveal} {...open} />;
}

export function DecisionsList({ decisions, more = 0, className, onOpen, onShowPanel }: { decisions: Decision[]; /** Posts waiting beyond these (morePosts). */ more?: number; className?: string } & Open) {
  if (!decisions.length) return null;
  return (
    <section aria-labelledby="decisions-h" className={cn("mx-5 mt-5 rounded-inset bg-muted p-2", className)}>
      <h2 id="decisions-h" className="px-3 pb-1 pt-2 text-section">
        Your next decisions
      </h2>
      <ul>
        {decisions.map(({ key, icon: Icon, title, why, open }) => (
          <ListRow
            key={key}
            onSelect={() => ("view" in open ? onOpen(open.view) : onShowPanel(open.panel))}
            leading={<Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            meta={why}
            trailing={<ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />}
            className="hover:bg-card"
          >
            <span className="line-clamp-2 text-label-strong">{title}</span>
          </ListRow>
        ))}
      </ul>
      {more > 0 && (
        <Link href={calendarHref({})} className="inline-flex min-h-9 items-center rounded-inset px-3 text-sm text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          and {more} more {more === 1 ? "post" : "posts"}
        </Link>
      )}
    </section>
  );
}

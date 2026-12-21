"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Gauge, Sparkles } from "lucide-react";
import { Entrance } from "@/components/data/entrance";
import { RollingNumber } from "@/components/data/rolling-number";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { EmptyState } from "@/components/ui/empty-state";
import { fetchAgents } from "@/components/agents/api";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { LoadError, formatDate, useLoad } from "@/components/settings/shared";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { cn } from "@/lib/utils";
import { zoneDay, type Zones } from "@/lib/zoned-time";
import { PageHeader } from "@/components/ui/page-header";
import { navFor } from "@/lib/nav";
import { urlHistoryHref } from "@/lib/seo-links";
import { WriteBrief } from "@/components/performance/seo-brief";
import { REPORTS, ReportSkeleton } from "@/components/performance/performance-skeletons";
import { PageSection } from "@/components/ui/page-section";
import { useReveal } from "@/components/ui/skeleton";

type Severity = "critical" | "high" | "medium" | "low";
type Finding = { id: string; category: string; severity: Severity; title: string; detail: string; fix: string; why?: string; urls?: string[] };
type Report = {
  id: string;
  kind: "SEO" | "GEO";
  score: number | null;
  summary: string;
  findings: Finding[];
  metrics: Record<string, unknown>;
  createdAt: string;
  /** Finding id → its open task's id (staff with tasks.read only). */
  openTasks?: Record<string, string>;
};
type PageSpeed = { performance: number | null; seo: number | null; accessibility: number | null; bestPractices: number | null };
type Crawler = { ua: string; purpose: string; allowed: boolean };
type Question = { question: string; mentioned: boolean; branded?: boolean; brands: string[]; failed?: boolean };

const PAGE_SPEED: [keyof PageSpeed, string][] = [["performance", "Performance (mobile)"], ["seo", "SEO"], ["accessibility", "Accessibility"], ["bestPractices", "Best practices"]];
/** What limited a report, by the metrics flag that says so. */
const NOTES = {
  robotsBlocked: "The site's robots.txt file keeps this audit off the site, so its pages couldn't be checked.",
  productPagesBlocked: "The site's robots.txt file blocks product pages, so they weren't checked.",
  summaryFallback: "The AI summary couldn't be written this time, so this is a plain summary of the findings.",
};
/** A report's score; null when robots.txt kept the audit off the site, whatever number came with it. */
export const scoreOf = (r: { score: number | null; metrics: Record<string, unknown> }) => (r.metrics.robotsBlocked ? null : r.score);
export const NO_SCORE = "robots.txt keeps this audit off the site";
export const SCORING_CHANGED = "Scoring changed, so don't compare with earlier scores.";
/** After "/ 100" on an SEO report: the score uses PageSpeed's performance and SEO numbers, or the one there is. */
export function speedNote(metrics: Record<string, unknown>) {
  const ps = metrics.pageSpeed as PageSpeed | null | undefined;
  return ps?.performance == null && ps?.seo == null ? ", doesn't include PageSpeed" : "";
}
export const questionsOf = (metrics: Record<string, unknown> | undefined) => (metrics?.questions ?? []) as Question[];
/** The share of questions that got the brand named unprompted; null when it wasn't measured. */
export function visibilityOf(metrics: Record<string, unknown> | undefined): number | null {
  const questions = questionsOf(metrics);
  // An older report stored 0 when every question named the brand, though nothing was measured.
  if (questions.length && questions.every((q) => q.branded || q.failed)) return null;
  return (metrics?.visibility as number | null | undefined) ?? null;
}
const SEVERITY_LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };
const TONE: Record<Severity, "bad" | "warn" | "muted"> = { critical: "bad", high: "bad", medium: "warn", low: "muted" };
const scoreTone = (n: number | null) => (n === null ? "text-muted-foreground" : n >= 80 ? "text-success" : n >= 50 ? "text-warning" : "text-destructive");

/** `tone`: the colour of a value that isn't a score out of 100. */
export function Score({ label, value, big, tone }: { label: string; value: number | string | null | undefined; big?: boolean; tone?: string }) {
  return (
    <div className="flex flex-col">
      <span className={cn("font-display font-medium tabular-nums", big ? "text-4xl" : "text-xl", value == null ? "text-muted-foreground" : tone ?? scoreTone(Number(value)))}>
        <RollingNumber className="block" text={String(value ?? "—")} />
      </span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

/** The small line under the figures that says why one is missing or bad. */
const Reason = ({ children }: { children: ReactNode }) => <p className="text-xs text-muted-foreground">{children}</p>;

export function ReportNotes({ metrics }: { metrics: Record<string, unknown> }) {
  return Object.entries(NOTES).map(([flag, note]) => (metrics[flag] ? <p key={flag} className="text-sm text-muted-foreground">{note}</p> : null));
}

/** Why PageSpeed, or one of its scores, is missing from an SEO report. */
export function SpeedReason({ metrics }: { metrics: Record<string, unknown> }) {
  const ps = metrics.pageSpeed as PageSpeed | null | undefined;
  if (!ps) {
    // Only reports from scoring version 2 on store a reason written for people.
    const error = Number(metrics.scoringVersion) >= 2 && metrics.pageSpeedError;
    return <Reason>PageSpeed wasn&apos;t measured this time.{error ? ` ${String(error).replace(/\.?$/, ".")}` : ""}</Reason>;
  }
  const missing = PAGE_SPEED.filter(([key]) => ps[key] == null).map(([, label]) => label);
  return missing.length ? <Reason>PageSpeed gave no score for: {missing.join(", ")}.</Reason> : null;
}

export function QuestionList({ questions, className }: { questions: Question[]; className?: string }) {
  return (
    <ul className={cn("flex flex-col gap-1.5", className)}>
      {questions.map((q) => (
        <li key={q.question} className="flex items-start gap-2">
          <StatusBadge tone={q.failed || q.branded ? "muted" : q.mentioned ? "good" : "warn"}>
            {q.failed ? "No answer" : q.branded ? "Names brand" : q.mentioned ? "Mentioned" : "Not yet"}
          </StatusBadge>
          <span>{q.question}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * `action`: beside each finding's row (Make a task); it drops under the row on a narrow screen. Closed rows show the
 * title and two lines of the why; open one for the detail, fix and pages.
 */
/** `history`: link each URL to its page history (flag `data` and the analytics read permission, decided by the page). */
export function Findings({ findings, action, history = false }: { findings: Finding[]; action?: (f: Finding) => ReactNode; history?: boolean }) {
  if (!findings.length) return <p className="text-sm text-muted-foreground">No issues found.</p>;
  return (
    <ol className="flex flex-col divide-y divide-border">
      {findings.map((f, i) => (
        <li key={f.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-3">
          <details className="group min-w-0 flex-1">
            <summary className="flex cursor-pointer list-none items-start gap-2">
              <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
              <span className="mt-0.5 w-5 shrink-0 text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <StatusBadge tone={TONE[f.severity]}>{SEVERITY_LABEL[f.severity]}</StatusBadge>
                  <span className="text-xs text-muted-foreground">{f.category}</span>
                </div>
                <p className="mt-1 text-sm font-medium">{f.title}</p>
                {f.why && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground group-open:line-clamp-none">{f.why}</p>}
              </div>
            </summary>
            <div className="ml-7 mt-2 flex flex-col gap-2 text-sm">
              <p className="whitespace-pre-line [overflow-wrap:anywhere]">{f.detail}</p>
              <p><span className="font-medium">Fix: </span>{f.fix}</p>
              {f.urls?.length ? (
                <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                  {f.urls.slice(0, 8).map((u) => (
                    <li key={u} className="truncate">
                      {history ? <Link href={urlHistoryHref(u)} className="underline-offset-2 hover:underline">{u}</Link> : u}
                    </li>
                  ))}
                  {f.urls.length > 8 && <li>+{f.urls.length - 8} more</li>}
                </ul>
              ) : null}
            </div>
          </details>
          {action ? <div className="ml-7 shrink-0 sm:ml-0">{action(f)}</div> : null}
        </li>
      ))}
    </ol>
  );
}

/** The task a finding has (made now, or the open one it already had), or null before asking. */
type FindingTaskMade = { taskId: string; existed: boolean } | null;

/** The finding's task control: "Make a task" until the server answers, then "Open task", which opens it in the tasks page's peek. */
export function findingTaskLink(made: FindingTaskMade): { label: string; href: string | null } {
  return made ? { label: "Open task", href: `/tasks?task=${encodeURIComponent(made.taskId)}` } : { label: "Make a task", href: null };
}

/**
 * "Make a task" on one finding (flag tasks, tasks.manage): POST returns the finding's open task if it has one (existed),
 * else a new one. A 409 means an older audit's open task holds this finding's number; its message says to close that first.
 */
function FindingTask({ url, taskId }: { url: string; taskId?: string }) {
  const [made, setMade] = useState<FindingTaskMade>(taskId ? { taskId, existed: true } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const link = findingTaskLink(made);

  const make = async () => {
    setBusy(true);
    setError("");
    try {
      const d = await request<{ task: { id: string }; existed: boolean }>(url, { method: "POST" });
      setMade({ taskId: d.task.id, existed: d.existed });
    } catch (e) {
      setError(errorMessage(e, "Couldn't make the task. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      {link.href ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={link.href}>{link.label}</Link>
          </Button>
          {made && !(taskId && made.taskId === taskId) ? (
            <span role="status" className="text-xs text-muted-foreground">
              {made.existed ? "This finding already has an open task." : "Task made."}
            </span>
          ) : null}
        </div>
      ) : (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void make()}>
          {busy ? "Making…" : link.label}
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * "Make all tasks": a task for every finding of this report that hasn't got one (the server skips findings with an open
 * task, and ones a person cancelled), then a link to them on the Performance tab.
 */
function MakeAllTasks({ url, kind, onStale, onMade }: { url: string; kind: "SEO" | "GEO"; onStale: () => void; onMade: () => void }) {
  const [made, setMade] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const make = async () => {
    setBusy(true);
    setError("");
    try {
      setMade((await request<{ made: number }>(url, { method: "POST" })).made);
      onMade(); // reload, so each finding shows its task
    } catch (e) {
      setError(errorMessage(e, "Couldn't make the tasks. Try again."));
      // A newer report replaced this one (404): show it.
      if (e instanceof ApiError && e.status === 404) onStale();
    } finally {
      setBusy(false);
    }
  };

  if (made !== null) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="text-xs text-muted-foreground">
          {made ? `${made} ${made === 1 ? "task" : "tasks"} made.` : "Every finding already has a task."}
        </span>
        <Button asChild size="sm" variant="outline">
          <Link href={`/tasks?area=seo&view=open&source=${kind.toLowerCase()}`}>Open tasks</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <Button size="sm" disabled={busy} onClick={() => void make()}>
        {busy ? "Making…" : "Make all tasks"}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const isRobotsBlock = (f: Finding) => f.id === "robots-blocks-all" || f.id === "robots-blocks-audit";
/** By title too: it was stored as robots-blocks-all before it had its own id. */
const blocksAuditOnly = (f: Finding) => f.id === "robots-blocks-audit" || f.title === "robots.txt blocks this audit";
/**
 * robots.txt blocking the site, on the GEO report: its task is on the SEO report when that lists it too (the server
 * refuses it here then, leftToSeo in finding-tasks.ts). "blocks this audit" there doesn't cover "blocks search engines".
 */
const taskOnSeo = (report: Report, f: Finding, seo: Report | null) =>
  report.kind === "GEO" && isRobotsBlock(f) && !report.openTasks?.[f.id] && !!seo?.findings.some((s) => isRobotsBlock(s) && (blocksAuditOnly(f) || !blocksAuditOnly(s)));

function Panel({ id, title, report, seo = null, agent, exportUrl, reportsUrl, findingTaskUrl, brief, history, zones, onStale, children }: { id: string; exportUrl: string; title: string; report: Report | null; seo?: Report | null; agent: string; reportsUrl: string; findingTaskUrl?: (reportId: string, findingId: string) => string; brief?: { base: string; canWriteArticles: boolean }; history: boolean; zones: Zones; onStale: () => void; children?: React.ReactNode }) {
  const score = report && scoreOf(report);
  return (
    <PageSection
      id={id}
      title={title}
      className="flex flex-col gap-4"
      description={
        report ? (
          <span className="flex items-baseline gap-2">
            <span className={cn("font-display text-2xl font-medium tabular-nums", scoreTone(score))}><RollingNumber text={String(score ?? "—")} /></span>
            <span>{score === null ? "No score" : `/ 100${report.kind === "SEO" ? speedNote(report.metrics) : ""}`} · Last run {formatDate(report.createdAt, zones)}{report.metrics.scoringChanged && score !== null ? ` · ${SCORING_CHANGED}` : ""}</span>
          </span>
        ) : undefined
      }
      actions={
        report ? (
          <>
            {findingTaskUrl && report.findings.some((f) => !taskOnSeo(report, f, seo)) ? <MakeAllTasks key={report.id} url={`${reportsUrl}/${encodeURIComponent(report.id)}/tasks`} kind={report.kind} onStale={onStale} onMade={onStale} /> : null}
            <ExportCsvButton url={exportUrl} label="Export to Excel" filename={`${id}-findings-${zoneDay(new Date(), zones.brand)}.xlsx`} />
          </>
        ) : undefined
      }
    >
      {report ? (
        <>
          <p className="text-sm leading-relaxed">{report.summary}</p>
          <ReportNotes metrics={report.metrics} />
          {children}
          <Findings
            findings={report.findings}
            history={history}
            action={findingTaskUrl || brief ? (f) => (
              <div className="flex flex-col items-start gap-2 sm:items-end">
                {findingTaskUrl && taskOnSeo(report, f, seo) ? <p className="text-xs text-muted-foreground">Its task is on the SEO report.</p> : findingTaskUrl ? <FindingTask key={`${report.id}:${f.id}:${report.openTasks?.[f.id] ?? ""}`} url={findingTaskUrl(report.id, f.id)} taskId={report.openTasks?.[f.id]} /> : null}
                {brief && (f.urls?.length ?? 0) >= 2 ? <WriteBrief key={`${report.id}:${f.id}`} base={brief.base} body={{ from: "finding", reportId: report.id, findingId: f.id }} canWriteArticles={brief.canWriteArticles} /> : null}
              </div>
            ) : undefined}
          />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          No report yet. Run the <Link href="/agents" className="text-link underline underline-offset-4 hover:decoration-2">{agent} agent</Link> to create one.
        </p>
      )}
    </PageSection>
  );
}

/**
 * `canReadAgents`: agents.read (from the shell). Without it the agents list is a 403, so it isn't watched.
 * `canMakeTasks`: the tasks flag is on and the role holds tasks.manage; each finding then gets "Make a task".
 * `bare`: the reports alone, without the page header (the Performance tabs draw it).
 */
export function AuditBoard({ workspaceId, brandId, canReadAgents, canMakeTasks = false, canSeeHistory = false, canWriteBriefs = false, canWriteArticles = false, bare = false }: {
  workspaceId: string; brandId: string; canReadAgents: boolean; canMakeTasks?: boolean; canSeeHistory?: boolean;
  /** The tasks flag, making tasks and seeing search numbers: "Write a brief" on a finding with two or more pages. */
  canWriteBriefs?: boolean;
  /** The blog flag and content.create: "Write an article" after a content brief. */
  canWriteArticles?: boolean;
  bare?: boolean;
}) {
  const reportsUrl = `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/brands/${encodeURIComponent(brandId)}/audit-reports`;
  const brief = canWriteBriefs ? { base: `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/brands/${encodeURIComponent(brandId)}`, canWriteArticles } : undefined;
  const findingTaskUrl = canMakeTasks ? (reportId: string, findingId: string) => `${reportsUrl}/${encodeURIComponent(reportId)}/findings/${encodeURIComponent(findingId)}/task` : undefined;
  const fetcher = useCallback(() => request<{ seo: Report | null; geo: Report | null }>(reportsUrl), [reportsUrl]);
  const { state, reload } = useLoad(fetcher);
  const { zones } = useBrandTimes(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/brands/${encodeURIComponent(brandId)}`);

  // A finished SEO or GEO run means a new report: watch the two agents' latest runs and reload when one changes.
  const runs = useRef<string | null>(null);
  useEffect(() => {
    if (!canReadAgents) return;
    let live = true;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      fetchAgents(workspaceId, brandId).then(
        ({ agents }) => {
          if (!live) return;
          const now = agents.filter((a) => a.key === "seo" || a.key === "geo").map((a) => `${a.lastRun?.id}:${a.lastRun?.status}`).join();
          if (runs.current !== null && runs.current !== now) reload();
          runs.current = now;
        },
        () => {},
      );
    };
    check();
    const t = setInterval(check, 6000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [workspaceId, brandId, reload, canReadAgents]);

  const reveal = useReveal(state.kind === "loading");
  let body: React.ReactNode;
  if (state.kind === "loading") body = <ReportSkeleton view="reports" />;
  else if (state.kind === "forbidden") body = <EmptyState icon={Gauge} title="You can't see performance" description="Ask a workspace owner for access." />;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else {
    const { seo, geo } = state.data;
    const ps = seo?.metrics.pageSpeed as PageSpeed | null | undefined;
    const questions = questionsOf(geo?.metrics);
    const answered = questions.filter((q) => !q.failed);
    const visibility = visibilityOf(geo?.metrics);
    // Reports before scoring version 2 call these search crawlers too: ClaudeBot only collects training data.
    const allCrawlers = (geo?.metrics.crawlers ?? []) as Crawler[];
    const forPerson = (c: Crawler) => c.purpose === "user" || c.ua === "ChatGPT-User" || c.ua === "Claude-User";
    const crawlers = allCrawlers.filter((c) => c.purpose === "search" && c.ua !== "ClaudeBot" && !forPerson(c));
    const blocked = crawlers.filter((c) => !c.allowed);
    const blockedForPerson = allCrawlers.filter((c) => forPerson(c) && !c.allowed);
    const competitors = (geo?.metrics.competitors ?? []) as { name: string; mentions: number }[];
    body = (
      <div className={cn("grid grid-cols-1 items-start gap-4 xl:grid-cols-2", reveal)}>
        <Panel {...REPORTS.seo} report={seo} agent="SEO" exportUrl={`${reportsUrl}/export?kind=SEO`} reportsUrl={reportsUrl} findingTaskUrl={findingTaskUrl} brief={brief} history={canSeeHistory} zones={zones} onStale={reload}>
          <div className="flex flex-col gap-3 rounded-xl bg-muted/40 px-4 py-3">
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              {PAGE_SPEED.map(([key, label]) => <Score key={key} label={label} value={ps?.[key]} />)}
            </div>
            {seo && <SpeedReason metrics={seo.metrics} />}
          </div>
        </Panel>
        <Panel {...REPORTS.geo} report={geo} seo={seo} agent="GEO" exportUrl={`${reportsUrl}/export?kind=GEO`} reportsUrl={reportsUrl} findingTaskUrl={findingTaskUrl} history={canSeeHistory} zones={zones} onStale={reload}>
          {geo && (
            <div className="flex flex-col gap-3 rounded-xl bg-muted/40 px-4 py-3">
              <div className="grid grid-cols-3 gap-x-6 gap-y-3">
                <Score label="Recommended unprompted" value={visibility} />
                <Score label="Citability" value={geo.metrics.citability as number | null} />
                <Score label="AI search crawlers allowed" value={crawlers.length ? `${crawlers.length - blocked.length} of ${crawlers.length}` : null} tone={blocked.length ? "text-destructive" : "text-success"} />
              </div>
              {visibility == null && <Reason>Recommended unprompted wasn&apos;t measured{questions.length ? ": no question without the brand's name was answered." : " this time."}</Reason>}
              {geo.metrics.citability == null && <Reason>Citability wasn&apos;t measured this time.</Reason>}
              {!crawlers.length && <Reason>AI search crawlers weren&apos;t checked.</Reason>}
              {blocked.length > 0 && <Reason>Blocked AI search crawlers: {blocked.map((c) => c.ua).join(", ")}.</Reason>}
              {blockedForPerson.length > 0 && <Reason>Blocked, but not counted here (opens pages only when a person asks): {blockedForPerson.map((c) => c.ua).join(", ")}.</Reason>}
              {questions.length > 0 && (
                <details className="group text-sm">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-muted-foreground">
                    <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
                    Questions asked: {answered.length < questions.length ? `${answered.length} of ${questions.length} answered, ` : ""}mentioned in {answered.filter((q) => q.mentioned).length} of {answered.length}
                  </summary>
                  <QuestionList questions={questions} className="mt-2" />
                </details>
              )}
              {competitors.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  <Sparkles className="mr-1 inline size-3" aria-hidden="true" />
                  AI recommends instead: {competitors.map((c) => `${c.name} (${c.mentions})`).join(", ")}
                </p>
              )}
            </div>
          )}
        </Panel>
      </div>
    );
  }

  if (bare) return body;
  return (
    <Entrance className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title={navFor("/performance").title}>
        How findable the brand is, in search engines and in AI assistants, and what to fix first.
      </PageHeader>
      {body}
    </Entrance>
  );
}

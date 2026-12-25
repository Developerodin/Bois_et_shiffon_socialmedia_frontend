"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useStoredChoice } from "@/components/shell/use-stored-choice";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronDown, ChevronRight, Compass, FileText, LineChart, LoaderCircle, PenLine, ShieldCheck, type LucideIcon } from "lucide-react";
import type { AgentSummary } from "@/components/agents/api";
import type { Conns } from "@/components/social/channel-connection";
import { PlanWithAgents } from "@/components/agents/plan-with-agents";
import { ensureWorkLanguage, isRunCancelled } from "@/components/languages/languages";
import { errorMessage, request } from "@/components/settings/api";
import { StripBars } from "@/components/calendar/calendar-skeletons";
import { useRunPrice } from "@/components/shell/use-plan-credits";
import { STRIP_COLLAPSED_KEY } from "@/components/agents/workflow-strip-skeleton";
import { Button } from "@/components/ui/button";
import { useReveal } from "@/components/ui/skeleton";
import { startWorkflow, useCurrentWorkflowId, useWorkflow, useWorkflowList } from "@/components/workflow/api";
import { PastWorkflowsDialog } from "@/components/workflow/past-workflows";
import { WorkflowDialog } from "@/components/workflow/workflow-panel";
import { fetchShared, JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { ANALYST_STAGE, CHAIN_AGENTS, CHAIN_STAGES, FLAG_LABEL, nextAction, STAGE_LABEL, stageFlag, stageState, workflowCounts, type NextAction, type StageFlag, type StageState, type WorkflowCounts } from "@/lib/agent-workflow";
import { calendarHref } from "@/lib/calendar-filter";
import { ideasFacetsUrl } from "@/lib/ideas-filter";
import { loadPlanCredits, withPrice, workspaceIdOf } from "@/lib/plan-credits";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { GATE_NOUN, gateOf, newRequestId, scopeLine, WAITS_FOR_RUNNER, WORKFLOW_SOURCE_LABEL, workflowStatusLabel } from "@/lib/workflow";
import { failedStage, overallState, stageNow, workflowDisplays, type OverallTone } from "@/lib/workflow-card";
import { linkedWorkflow, withoutLinkedWorkflow } from "@/lib/workflow-progress";
import { navigate } from "@/lib/workspace-view";
import { MAX_WORKFLOW_POSTS, type IdeaFacets } from "@/shared";

/** Where a placement remembers open/closed: a default-collapsed one (Month) keeps its own choice. */
const collapsedKeyOf = (defaultCollapsed: boolean) => (defaultCollapsed ? `${STRIP_COLLAPSED_KEY}.compact` : STRIP_COLLAPSED_KEY);
// Module-level: useJob restarts its polling when these change.
const pickAgents = (d: { agents: AgentSummary[] }) => d.agents;
const pickFacets = (d: { facets?: IdeaFacets }) => d.facets ?? null;
const pickPosts = (d: { items: { status: string; studio?: boolean; latest?: { check?: { overall?: string } | null } | null }[] }) => d.items;
const SHOWN = new Set<string>([...CHAIN_STAGES.map((s) => s.key), ANALYST_STAGE.key]);
const going = (run: AgentSummary["lastRun"] | undefined) => run?.status === "QUEUED" || run?.status === "RUNNING";
const busy = (agents: AgentSummary[]) => agents.some((a) => SHOWN.has(a.key) && going(a.lastRun));
// Polls only while a run is queued or running: an idle brand reads the list once (a run started here refreshes it).
const idle = (agents: AgentSummary[]) => !busy(agents);
const once = () => true;
const DOT: Record<StageState, string> = { idle: "bg-muted-foreground/40", queued: "bg-primary/40", running: "bg-primary", completed: "bg-success", failed: "bg-destructive" };
const FLAG_DOT: Record<NonNullable<StageFlag>, string> = { waiting: "bg-warning", approval: "bg-warning", attention: "bg-destructive" };
const TONE_DOT: Record<OverallTone, string> = { running: DOT.running, waiting: FLAG_DOT.waiting, attention: FLAG_DOT.attention, failed: DOT.failed, done: DOT.completed, idle: DOT.idle };
const ICON: Record<string, LucideIcon> = { scout: Compass, planner: CalendarDays, brief: FileText, creator: PenLine, quality: ShieldCheck, analyst: LineChart };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
// Shown only on a container wide enough for the full cards (a phone gets one line per stage).
const wideBlock = "hidden @min-[34rem]/wf:block";
const wideInline = "hidden @min-[34rem]/wf:inline";
// The accordion's timings: open 240 ms ease-out, close 200 ms ease-in.
const OPEN_MOTION = "duration-[240ms] ease-out";
const CLOSE_MOTION = "duration-200 ease-in";

/** A stage's queue count, its label, an extra line and its next step, from the current queues. */
function stageWork(key: string, c: WorkflowCounts): { count: number | null; label: string; short: string; extra?: string; next: string } {
  switch (key) {
    case "scout":
      return { count: c.newIdeas, label: "new ideas to review", short: "new ideas", next: c.newIdeas ? "Review ideas" : "Find ideas" };
    case "planner":
      return { count: c.shortlisted, label: "ideas shortlisted", short: "shortlisted", extra: c.heldIdeas ? `${c.heldIdeas} more waiting in a workflow` : undefined, next: c.shortlisted ? "Plan selected ideas" : c.newIdeas ? "Shortlist ideas first" : "Waits for ideas" };
    case "brief":
      return { count: c.toBrief, label: "posts waiting for a brief", short: "to brief", next: c.toBrief ? "Write briefs" : "Nothing waiting" };
    case "creator":
      return { count: c.toDraft, label: "posts waiting for a draft", short: "to draft", next: c.toDraft ? "Write drafts" : "Nothing waiting" };
    default:
      return {
        count: c.toCheck,
        label: "drafts to check",
        short: "to check",
        extra: c.blocked === null ? undefined : `${c.blocked} blocked · ${c.awaitingApproval} awaiting approval`,
        next: c.blocked ? "Review blocked drafts" : c.toCheck ? "Check drafts" : c.awaitingApproval ? "Review approvals" : "Nothing waiting",
      };
  }
}

/** What the counts leave out: a workflow's own ideas and posts, which wait for its approvals. */
function countsNote(c: WorkflowCounts): string {
  const held = [c.heldPosts ? plural(c.heldPosts, "post", "posts") : null, c.heldIdeas ? plural(c.heldIdeas, "idea", "ideas") : null].filter(Boolean).join(" and ");
  return `Counts are what waits now for each agent, not the output of one run. Ideas and posts in a workflow are not counted${held ? ` (${held} now)` : ""}: they wait for that workflow's review.`;
}

/** The banner's sentence for a next step (also the collapsed line's). */
function nextTitle(n: NextAction): string {
  switch (n.kind) {
    case "blocked":
      return `${plural(n.count, "draft needs", "drafts need")} attention`;
    case "chain":
      return n.toBrief && n.toDraft
        ? `${plural(n.toBrief, "post is", "posts are")} waiting for a brief, ${n.toDraft} for a draft`
        : n.toBrief
          ? `${plural(n.toBrief, "post is", "posts are")} waiting for a brief`
          : `${plural(n.toDraft, "post is", "posts are")} waiting for a draft`;
    case "working":
      return `The agents are working on ${plural(n.count, "post", "posts")}`;
    case "plan":
      return `${plural(n.count, "shortlisted idea is", "shortlisted ideas are")} ready to plan`;
    case "review-ideas":
      return `${plural(n.count, "new idea is", "new ideas are")} ready for review`;
    case "approvals":
      return `${plural(n.count, "post is", "posts are")} awaiting approval`;
    case "create":
      return "Nothing is waiting for you";
  }
}

/** The banner's sentence while the current workflow waits at a gate. */
const gateTitle = (gate: "ideas" | "plan" | "briefs") => (gate === "ideas" ? "Scout's ideas are ready for your review" : gate === "plan" ? "The plan is ready for your review" : "The briefs are ready for your review");
/** Connection id → account name, to name a post's account in the workflow's review. */
const accountsOf = (conns: Conns | undefined) => new Map(conns && typeof conns === "object" ? conns.list.map((c) => [c.id, c.displayName]) : []);

/** The chain's note when every waiting post already has its brief: nothing runs before the review. */
const CHAIN_REVIEW_NOTE = `Their briefs are written: review them, and once you approve, the Creator and Quality prepare each post for your approval. Up to ${MAX_WORKFLOW_POSTS} posts at a time.`;
const NEXT_NOTE: Record<NextAction["kind"], string> = {
  blocked: "Quality found a blocking issue in these drafts. Fix them, or send them back to the Creator.",
  chain: `The Brief writer writes their briefs, then stops for your review. Once you approve, the Creator and Quality prepare each post for your approval. Up to ${MAX_WORKFLOW_POSTS} posts at a time.`,
  working: "Each post gets its brief, draft and quality check, then waits for your approval.",
  plan: "Create with agents plans them into dated posts, then stops for your review of the plan and then of the briefs.",
  "review-ideas": "Scout's ideas wait for you: shortlist the ones worth planning.",
  approvals: "They wait for your decision before they can be scheduled.",
  create: "Pick channels and let the agents plan, write and check new posts.",
};

function Dot({ state, flag }: { state: StageState; flag?: StageFlag }) {
  if (!flag && state === "running") return <LoaderCircle aria-hidden className="size-3 shrink-0 animate-spin text-primary motion-reduce:animate-none" />;
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", flag ? FLAG_DOT[flag] : DOT[state])} />;
}

/**
 * The content workflow: a next-step banner (the first open dependency, one action), the five production stages
 * (Scout → Planner → Brief writer → Creator → Quality), each with its last run's state, what waits for it now and its
 * next step, and the Analyst apart as the learning agent. Counts are the brand's current queues from the ideas' totals and
 * the calendar's list (shared requests other panels already make), never one run's output. A stage opens its agent (never
 * starts it): in the page's own peek when `onOpenAgent` is given (Scout's card and Review ideas open the Ideas panel
 * there, `onOpenIdeas`), else on the Overview. Collapsible, remembered per browser. Only for roles that read agents; starting runs needs
 * agents.run. `filter`, `conns`: a channel calendar's channel and the connections, so the Plan with agents dialog the
 * banner opens preselects that channel, as the toolbar's does.
 * Posts waiting for a brief or a draft are carried on by a workflow too (start "brief"): its Brief writer, then the
 * briefs' review, so nothing runs past an agent without a person; its dialog opens on start.
 * The current workflow (the latest "Create with agents" of the last 30 days, not cancelled) shows as a scope line
 * (products · networks · planned posts, from what it stored) with its status; Open shows it, with its review when it
 * waits for a person. A workflow waiting for its ideas, plan or briefs to be approved takes the banner first: its posts
 * aren't counted in the stages' queues (they wait for that approval, not for a plain run of the chain).
 */
export function AgentWorkflowStrip({ base, perms, className, filter, conns, onOpenAgent, onOpenIdeas, defaultCollapsed = false, loading }: {
  base: string; perms: string[]; className?: string; filter?: string; conns?: Conns; onOpenAgent?: (key: string) => void; onOpenIdeas?: () => void;
  /** Start collapsed (the calendar's Month view, so the grid fills the page); the choice made there is remembered apart. */
  defaultCollapsed?: boolean;
  /** What holds the card's place until the agents are read; nothing without it. */
  loading?: (collapsed: boolean) => ReactNode;
}) {
  const canRead = perms.includes("agents.read");
  const canRun = perms.includes("agents.run");
  const { data: agents, failed: agentsFailed } = useJob(`${base}/agents`, { pick: pickAgents as (d: never) => AgentSummary[], done: idle, intervals: JOB_INTERVALS.agents, off: !canRead });
  const reveal = useReveal(!!loading && !agents);
  const running = agents ? busy(agents) : false;
  // Ideas and posts move with the runs: read again while one goes, once otherwise.
  // The ideas' totals from the paged list (the plain list stops at the best 100).
  const ideas = useJob(ideasFacetsUrl(base, "review"), { pick: pickFacets as (d: never) => IdeaFacets | null, done: running ? undefined : once, intervals: JOB_INTERVALS.always, off: !canRead }).data;
  const posts = useJob(`${base}/content`, { pick: pickPosts as (d: never) => { status: string }[], done: running ? undefined : once, intervals: JOB_INTERVALS.always, off: !canRead }).data;
  const workspaceId = workspaceIdOf(base);
  // Prices only for roles that can start a run: others never load the subscription for this.
  const priceWs = canRun ? workspaceId : null;
  const price = { brief: useRunPrice(priceWs, "brief"), analyst: useRunPrice(priceWs, "analyst") };
  const [starting, setStarting] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  // Open or closed per placement, remembered per browser ("1" closed, "0" open; nothing saved: the placement's default).
  const { value: collapsed, pick: pickCollapsed } = useStoredChoice(collapsedKeyOf(defaultCollapsed), (raw) => (raw === null ? defaultCollapsed : raw === "1"), defaultCollapsed, { serialize: (c) => (c ? "1" : "0") });
  // No transitions until the stored open/closed state is applied: the card never animates from the default to it.
  const [ready, setReady] = useState(false);
  const bodyId = useId();
  const collapsedKey = collapsedKeyOf(defaultCollapsed);
  const workflowId = useCurrentWorkflowId(base, !canRead);
  const workflow = useWorkflow(base, workflowId ?? null, !canRead).data;
  const [workflowOpen, setWorkflowOpen] = useState(false);
  // Any workflow besides the card's own (the list is the card's own request): Past workflows lists them, 20 at most.
  const hasPast = (useWorkflowList(base, !canRead) ?? []).some((w) => w.id !== workflowId);
  const [pastOpen, setPastOpen] = useState(false);
  // The workflow started here for the waiting posts, or one picked from Past workflows: its dialog opens on it,
  // whichever workflow the card shows.
  const [startedId, setStartedId] = useState<string | null>(null);
  // A link to one workflow (?workflow=<id>: the notifications on /calendar and /social) opens it in the same dialog; closing
  // takes the link out of the URL. One strip per page, so one dialog.
  const router = useRouter();
  const pathname = usePathname();
  const linked = linkedWorkflow(useSearchParams().toString());
  const gate = workflow ? gateOf(workflow.status) : null;
  useEffect(() => {
    // Two frames: the stored state's render has painted before transitions switch on.
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(id);
  }, [collapsedKey, defaultCollapsed]);
  // A workflow step finishing moves posts and ideas: read both lists again when the current workflow's status changes or it
  // is no longer current (cancelled, dismissed)
  // (not on its first read), so the next step and "All stages completed" never rest on counts from before it.
  const wfStatus = workflow?.status;
  const seenStatus = useRef<string | undefined>(undefined);
  useEffect(() => {
    const before = seenStatus.current;
    seenStatus.current = wfStatus;
    if (!canRead || !before || before === wfStatus) return;
    void Promise.all([fetchShared(`${base}/content`, true), fetchShared(ideasFacetsUrl(base, "review"), true)]).catch(() => undefined);
  }, [wfStatus, base, canRead]);
  const toggle = () => pickCollapsed(!collapsed);
  // As Plan with agents starts one: the team language first, then the run; the strips share the agents list and poll.
  async function start(agent: string) {
    setStarting(agent);
    setRunError(null);
    try {
      await ensureWorkLanguage(base);
      await request(`${base}/agents/${encodeURIComponent(agent)}/runs`, { method: "POST", body: "{}" });
      if (workspaceId) void loadPlanCredits(workspaceId, true);
      // Wait for the list to show the run queued, so a charged button can't be pressed twice in between.
      await fetchShared(`${base}/agents`, true).catch(() => undefined);
    } catch (e) {
      if (!isRunCancelled(e)) setRunError(errorMessage(e, "Couldn't start the agent. Try again."));
    } finally {
      setStarting(null);
    }
  }
  // Run the chain, as a workflow: it claims the waiting posts (Brief writer charged when some wait for a brief).
  async function carryOn(toBrief: number) {
    setStarting("chain");
    setRunError(null);
    try {
      await ensureWorkLanguage(base);
      const w = await startWorkflow(base, { requestId: newRequestId(), source: "web-chain", start: "brief", targets: [], productMode: "catalogue" });
      if (toBrief && workspaceId) void loadPlanCredits(workspaceId, true);
      // The posts moved into the workflow and a run may be queued: read both before the button can be pressed again.
      await Promise.all([fetchShared(`${base}/agents`, true), fetchShared(`${base}/content`, true)]).catch(() => undefined);
      setStartedId(w.id);
      setWorkflowOpen(true);
    } catch (e) {
      if (!isRunCancelled(e)) setRunError(errorMessage(e, "Couldn't start the agents. Try again."));
    } finally {
      setStarting(null);
    }
  }
  if (canRead && !agents && !agentsFailed) {
    if (loading) return loading(collapsed);
    // Under Month its place is held while it loads, or the weeks above would shrink when it comes.
    if (defaultCollapsed) return <StripBars className={className} />;
  }
  if (!canRead || !agents) return null;
  const runOf = (key: string) => agents.find((a) => a.key === key)?.lastRun;
  // A review is for people who can run the agents; others read who it waits for.
  const gateLine = (g: NonNullable<typeof gate>) => (canRun ? gateTitle(g) : WAITS_FOR_RUNNER);
  const counts = workflowCounts(ideas, posts);
  const next = nextAction(counts, agents.some((a) => CHAIN_AGENTS.includes(a.key) && going(a.lastRun)));
  // The workflow still loading: its stages and status aren't known yet, so the cards and header say nothing for it.
  const wfLoading = workflowId === undefined || (!!workflowId && !workflow);
  const shown = workflowDisplays(workflow ?? null);
  const failed = failedStage(workflow ?? null);
  const overall = wfLoading ? null : overallState({ workflow: workflow ?? null, lastRun: runOf, next });
  // The collapsed header's one line: the gate, a failed workflow step (the header names it; this says what to do), else
  // the next step (none when nothing waits).
  const nextLine = gate ? gateLine(gate) : failed ? "Open the workflow and try again" : next && next.kind !== "create" ? nextTitle(next) : null;

  const action = (n: NextAction): ReactNode => {
    switch (n.kind) {
      case "blocked":
        return <Button asChild size="sm"><Link href={calendarHref({ status: "toWrite", need: "blocked" })}>Review issues</Link></Button>;
      case "chain":
        return canRun ? (
          <Button size="sm" onClick={() => void carryOn(n.toBrief)} disabled={starting !== null}>
            {starting === "chain" && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
            {n.toBrief ? withPrice("Write the briefs", price.brief) : "Review the briefs"}
          </Button>
        ) : null;
      case "plan":
        return <PlanWithAgents key={filter ?? ""} base={base} perms={perms} filter={filter} conns={conns} label="Plan selected ideas" />;
      case "review-ideas":
        return onOpenIdeas ? <Button size="sm" onClick={onOpenIdeas}>Review ideas</Button> : <Button asChild size="sm"><Link href="/?peek=ideas">Review ideas</Link></Button>;
      case "approvals":
        return <Button asChild size="sm"><Link href={calendarHref({ status: "awaiting" })}>Review approvals</Link></Button>;
      case "create":
        return <PlanWithAgents key={filter ?? ""} base={base} perms={perms} filter={filter} conns={conns} label="Create with agents" variant="outline" />;
      default:
        return null;
    }
  };

  const analystRun = runOf(ANALYST_STAGE.key);
  const analystState = stageState(analystRun);
  const analystWhen = timeAgo(analystRun?.finishedAt ?? analystRun?.startedAt);
  const analystClass = cn("flex min-h-9 min-w-0 items-center gap-1.5 rounded-md pr-1 text-left hover:underline", focusRing);
  const analystName = (
    <>
      <LineChart aria-hidden className="size-3.5 shrink-0 text-primary-strong" />
      <span className="font-medium">{ANALYST_STAGE.label}</span>
      <span className={cn(wideInline, "text-muted-foreground")}>· Learning</span>
    </>
  );

  return (
    <section aria-label="Content workflow" className={cn("@container/wf min-w-0 rounded-card border border-card-line bg-card", className, reveal)}>
      {/* The whole header toggles. The next step shows here in both states (the open body's banner says it too). Its focus
          ring is the design system's ring, inset so it stays inside the card's border. Its end keeps clear of the
          assistant's floating button (AssistantFab). */}
      <button type="button" onClick={toggle} aria-expanded={!collapsed} aria-controls={bodyId} className={cn("flex min-h-11 w-full min-w-0 items-center gap-3 rounded-card px-3 py-2 pr-[max(0.75rem,calc(var(--assistant-fab-w,0px)-1rem))] text-left hover:bg-muted/50 focus-visible:ring-inset", focusRing)}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="text-sm font-medium">Content workflow</span>
            <span className="text-xs text-muted-foreground">5 production agents · 1 learning agent</span>
          </span>
          {/* Shown open and collapsed alike (owner, 2026-12-08), so the header's height never changes on a toggle and a
              scrolled page doesn't shift (R11's 8 px nudge: the line appeared at once on close while the body was still
              open, and scroll anchoring moved the page). */}
          {nextLine && <span className="truncate text-xs text-muted-foreground">Next: {nextLine}</span>}
        </span>
        {overall && (
          <span className="flex min-w-0 shrink items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_DOT[overall.tone])} />
            <span className="sr-only truncate @min-[24rem]/wf:not-sr-only">{overall.label}</span>
          </span>
        )}
        <ChevronDown aria-hidden className={cn("size-4 shrink-0", ready && "transition-transform duration-[180ms] ease-out motion-reduce:transition-none", !collapsed && "rotate-180")} />
      </button>
      {/* Height animates as grid rows 0fr → 1fr (the calendar below reflows, never animated); the body stays mounted so
          polling never remounts it, and is inert while closed so nothing in it takes focus. */}
      <div
        id={bodyId}
        inert={collapsed}
        className={cn(
          "grid grid-cols-[minmax(0,1fr)]",
          ready && "transition-[grid-template-rows] motion-reduce:transition-none",
          collapsed ? cn("grid-rows-[0fr]", CLOSE_MOTION) : cn("grid-rows-[1fr]", OPEN_MOTION),
        )}
      >
        <div className="min-h-0 overflow-clip">
        <div className={cn("flex flex-col gap-3 border-t border-border p-3 motion-reduce:translate-y-0", ready && "transition-[opacity,translate] motion-reduce:transition-none", collapsed ? cn("-translate-y-1.5 opacity-0", CLOSE_MOTION) : cn("translate-y-0 opacity-100", OPEN_MOTION))}>
          {workflow ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {/* What the workflow stored: where it started, products · channels · planned posts, its status and the posts
                  it has awaiting approval (a DONE status already words them). */}
              <span className="min-w-0 flex-1 basis-56">
                <span className="text-muted-foreground">Current workflow: </span>
                <span className="font-medium">{WORKFLOW_SOURCE_LABEL[workflow.source] ?? workflow.source}</span>
                <span className="text-muted-foreground"> · {timeAgo(workflow.createdAt)}</span>
                <span className="block truncate" title={scopeLine(workflow)}>{scopeLine(workflow)}</span>
              </span>
              <span className="text-muted-foreground">
                {workflowStatusLabel(workflow, canRun)}
                {/* The workflow's own posts awaiting approval; a DONE status already words them. */}
                {workflow.status !== "DONE" && (workflow.posts.AWAITING_APPROVAL ?? 0) > 0 && ` · ${workflow.posts.AWAITING_APPROVAL} awaiting approval`}
              </span>
              {/* At a gate or a failed step the banner opens it (a gate's only for people who can approve it). */}
              {!(gate && canRun) && !failed && (
                <Button size="sm" variant="ghost" onClick={() => setWorkflowOpen(true)}>Open</Button>
              )}
              {hasPast && <Button size="sm" variant="ghost" onClick={() => setPastOpen(true)}>Past workflows</Button>}
            </div>
          ) : workflowId === null ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <p className="min-w-0 flex-1 basis-48 text-muted-foreground">{hasPast ? "No current workflow" : "No workflow yet"}: Create with agents picks where to post, the products and the ideas.</p>
              {hasPast && <Button size="sm" variant="ghost" onClick={() => setPastOpen(true)}>Past workflows</Button>}
            </div>
          ) : null}
          {gate ? (
            <div role="status" className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 @min-[34rem]/wf:flex-row @min-[34rem]/wf:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Next action</p>
                <p className="text-sm font-medium">{gateLine(gate)}</p>
                <p className={cn(wideBlock, "text-xs text-muted-foreground")}>The agents wait for {canRun ? "your " : ""}approval of the whole batch before the next one starts.</p>
              </div>
              {canRun && (
                <div className="shrink-0">
                  <Button size="sm" onClick={() => setWorkflowOpen(true)}>Review {GATE_NOUN[gate]}</Button>
                </div>
              )}
            </div>
          ) : failed ? (
            <div role="status" className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 @min-[34rem]/wf:flex-row @min-[34rem]/wf:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Next action</p>
                <p className="text-sm font-medium">{failed} failed</p>
                <p className={cn(wideBlock, "text-xs text-muted-foreground")}>The workflow stopped at this step. Open it to see why and try again.</p>
              </div>
              <div className="shrink-0">
                <Button size="sm" onClick={() => setWorkflowOpen(true)}>Open workflow</Button>
              </div>
            </div>
          ) : next && (
            <div role="status" className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 @min-[34rem]/wf:flex-row @min-[34rem]/wf:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Next action</p>
                <p className="text-sm font-medium">{nextTitle(next)}</p>
                <p className={cn(wideBlock, "text-xs text-muted-foreground")}>{next.kind === "chain" && !next.toBrief ? CHAIN_REVIEW_NOTE : NEXT_NOTE[next.kind]}</p>
              </div>
              <div className="shrink-0">{action(next)}</div>
            </div>
          )}
          {runError && <p role="alert" className="text-xs text-destructive">{runError}</p>}
          {/* One row on a wide container, 3 + 2 at medium, one line per stage on narrow (number, name, state, count; the
              rest is in the card's name and its peek). Each connector lives in its stage's item, so it never wraps alone. */}
          <ol className="grid grid-cols-1 gap-1.5 @min-[34rem]/wf:grid-cols-3 @min-[34rem]/wf:gap-3 @min-[48rem]/wf:grid-cols-5 @min-[48rem]/wf:gap-4">
            {CHAIN_STAGES.map((s, i) => {
              const run = runOf(s.key);
              const { state, flag: wfFlag, past } = stageNow(run, shown?.[s.key]);
              const flag = stageFlag(s.key, counts);
              // The workflow's own flag first; else a run going or failed says more than the workload, whose flag
              // otherwise replaces Idle/Completed.
              const shownFlag = wfFlag ?? (flag && (state === "idle" || state === "completed") ? flag : null);
              const stateLabel = wfLoading ? "Loading" : shownFlag ? FLAG_LABEL[shownFlag] : STAGE_LABEL[state];
              const work = stageWork(s.key, counts);
              const Icon = ICON[s.key];
              // "14 d", not "14 d ago": the line has to fit a fifth of a 1440 window.
              const when = timeAgo(run?.finishedAt ?? run?.startedAt, undefined, { short: true });
              // In this page's peek when it has one (Scout: its ideas), else the agent on the Overview.
              const openHere = s.key === "scout" ? onOpenIdeas : onOpenAgent && (() => onOpenAgent(s.key));
              const card = {
                "aria-label": `${s.label}: now ${stateLabel.toLowerCase()}${past ? `, last run ${STAGE_LABEL[past].toLowerCase()}${when ? ` ${when} ago` : ""}` : ""}. ${work.count ?? "unknown"} ${work.label}. Next: ${work.next}`,
                className: cn("flex h-full w-full min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-left text-xs hover:border-foreground/25 hover:bg-muted/40 @min-[34rem]/wf:flex-col @min-[34rem]/wf:items-stretch @min-[34rem]/wf:gap-1.5 @min-[34rem]/wf:p-2.5", focusRing),
              };
              const body = (
                <>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 @min-[34rem]/wf:flex-none">
                    <span className="text-muted-foreground tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                    <Icon aria-hidden className="size-3.5 shrink-0 text-primary-strong" />
                    <span className="truncate font-medium text-foreground">{s.label}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground @min-[34rem]/wf:min-w-0 @min-[34rem]/wf:shrink">
                    <Dot state={wfLoading ? "idle" : state} flag={wfLoading ? null : shownFlag} />
                    <span>{stateLabel}</span>
                  </span>
                  {/* History: the agent's finished run beside a stage the workflow hasn't run; short so it never truncates. */}
                  {past && !wfLoading && (
                    <span className={cn(wideBlock, "text-muted-foreground")}>
                      Last: {STAGE_LABEL[past].toLowerCase()}
                      {when && ` · ${when}`}
                    </span>
                  )}
                  <span className="flex shrink-0 items-baseline gap-1 @min-[34rem]/wf:min-w-0 @min-[34rem]/wf:shrink @min-[34rem]/wf:gap-1.5">
                    <span className="font-semibold tabular-nums text-foreground @min-[34rem]/wf:text-lg @min-[34rem]/wf:leading-tight">{work.count ?? "–"}</span>
                    <span className="text-muted-foreground @min-[34rem]/wf:hidden">{work.short}</span>
                    <span className={cn(wideInline, "min-w-0 text-muted-foreground")}>{work.label}</span>
                  </span>
                  {work.extra && <span className={cn(wideBlock, "text-muted-foreground")}>{work.extra}</span>}
                  <span className={cn(wideBlock, "mt-auto text-muted-foreground")}>Next: <span className="text-foreground">{work.next}</span></span>
                </>
              );
              return (
                <li key={s.key} className="relative min-w-0">
                  {i > 0 && (
                    <span aria-hidden className="absolute top-1/2 -left-4 hidden w-4 -translate-y-1/2 justify-center text-muted-foreground @min-[48rem]/wf:flex">
                      <ChevronRight className="size-3.5" />
                    </span>
                  )}
                  {openHere ? (
                    <button type="button" onClick={openHere} {...card}>
                      {body}
                    </button>
                  ) : (
                    <Link href={`/?agent=${encodeURIComponent(s.key)}`} {...card}>
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
          <p className={cn(wideBlock, "text-xs text-muted-foreground")}>{countsNote(counts)}</p>
          {/* The Analyst learns from results; it is not a step of the chain and never blocks it. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-dashed border-border px-2.5 py-1.5 text-xs @min-[34rem]/wf:py-2.5">
            {onOpenAgent ? (
              <button type="button" onClick={() => onOpenAgent(ANALYST_STAGE.key)} className={analystClass}>
                {analystName}
              </button>
            ) : (
              <Link href={`/?agent=${ANALYST_STAGE.key}`} className={analystClass}>
                {analystName}
              </Link>
            )}
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Dot state={analystState} />
              {STAGE_LABEL[analystState]}
              {analystWhen && ` · ${analystWhen}`}
            </span>
            <span className={cn(wideInline, "min-w-0 flex-1 basis-48 text-muted-foreground")}>Learns from your published posts&apos; results. Outside the chain.</span>
            {canRun && (
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => void start(ANALYST_STAGE.key)} disabled={starting !== null || going(analystRun)}>
                {(starting === ANALYST_STAGE.key || going(analystRun)) && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
                {withPrice("Run analysis", price.analyst)}
              </Button>
            )}
          </div>
        </div>
        </div>
      </div>
      {pastOpen && (
        <PastWorkflowsDialog
          base={base}
          canRun={canRun}
          open={pastOpen}
          onOpenChange={setPastOpen}
          onPick={(id) => {
            // One dialog at a time: the list closes, the picked workflow opens.
            setPastOpen(false);
            setStartedId(id);
            setWorkflowOpen(true);
          }}
        />
      )}
      {(linked ?? startedId ?? workflow?.id) && (workflowOpen || !!linked) && (
        <WorkflowDialog
          base={base}
          workflowId={(linked ?? startedId ?? workflow?.id)!}
          canRun={canRun}
          accounts={accountsOf(conns)}
          open
          onOpenChange={(o) => {
            if (o) return;
            // Closing only hides it: the workflow carries on (or waits at its review).
            setWorkflowOpen(false);
            setStartedId(null);
            if (linked) navigate(router, withoutLinkedWorkflow(window.location.search, pathname), pathname, "replace");
          }}
        />
      )}
    </section>
  );
}

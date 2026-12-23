"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AgentSummary } from "@/components/agents/api";
import { ScoutIdeaList } from "@/components/agents/drawer/idea-list";
import { LegacyIdeaCard } from "@/components/agents/drawer/legacy-idea-card";
import { useFeatureOn } from "@/components/shell/features";
import { PlanWithAgents } from "@/components/agents/plan-with-agents";
import { translateIdeas, type TranslatedIdea } from "@/components/languages/languages";
import { errorMessage, request } from "@/components/settings/api";
import { useBrandTimes, type BrandTimes } from "@/components/shell/brand-zone";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { LoadGate, pickPostByIdea, useBrandData, type Opportunity } from "@/components/workspace/content-panels";
import { filterIdeas, ideaCounts, ideaNoun, planLabel, type IdeaFilter } from "@/components/agents/drawer/drawer-lists";
import { plannableNow } from "@/components/agents/drawer/idea-actions";
import { STAGE_LABEL, stageState } from "@/lib/agent-workflow";
import { MAX_WORKFLOW_IDEAS, type IdeaFacets } from "@/shared";
import { useInstant } from "@/components/workspace/use-instant";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { ideasFacetsUrl } from "@/lib/ideas-filter";

export type DrawerOutputsProps = { base: string; workspaceId: string; brandId: string; perms: string[]; agent: AgentSummary | null; onOpenPost: (id: string) => void; onRan: () => void };

// Module-level picks: useBrandData restarts its polling when `pick` changes.
const pickIdeas = (d: { opportunities: Opportunity[] }) => d.opportunities;

const FILTERS: readonly { value: IdeaFilter; label: string }[] = [
  { value: "review", label: "To review" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
];
const EMPTY: Record<IdeaFilter, string> = {
  review: "No new ideas to review.",
  shortlisted: "Nothing shortlisted. Shortlist the ideas you like, then plan them into posts.",
  dismissed: "No dismissed ideas.",
  all: "No ideas yet. Run Scout to find what to post about.",
};

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border px-3 py-2">
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

/** The agent's last run, apart from the ideas' state. Nothing when the agent isn't known. */
function LastRun({ agent, fmt }: { agent: AgentSummary | null; fmt: BrandTimes["fmt"] }) {
  if (!agent) return null;
  const run = agent.lastRun;
  const at = run?.finishedAt ?? run?.startedAt;
  return (
    <p className="text-xs text-muted-foreground">
      Last run: {STAGE_LABEL[stageState(run)]}
      {at ? ` · ${fmt(at)}` : run ? "" : " · never run"}
    </p>
  );
}

const pickFacets = (d: { facets?: IdeaFacets }) => d.facets ?? null;

/** Scout's Overview with the flag `scout-ideas`: every idea's tab, counted by the server (facets), then the last run. */
function ScoutTabsOverview({ base, agent }: DrawerOutputsProps) {
  const { data: f, failed, reload } = useJob(ideasFacetsUrl(base, "review"), { pick: pickFacets as (d: never) => IdeaFacets | null, intervals: JOB_INTERVALS.agentWatch });
  const { fmt } = useBrandTimes(base);
  return (
    <div className="flex flex-col gap-4 p-4">
      <LoadGate ready={!!f} failed={failed} what="ideas" onRetry={() => void reload()} rows={3}>
        {f && (
          <section aria-labelledby="scout-ov-h" className="flex flex-col gap-2">
            <h3 id="scout-ov-h" className="text-sm font-semibold">Ideas now</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="To review" value={f.tabs.review} />
              <Stat label="Shortlisted" value={f.tabs.shortlisted} />
              <Stat label="Snoozed" value={f.tabs.snoozed} />
              <Stat label="Planned into posts" value={f.tabs.planned} />
              <Stat label="History" value={f.tabs.history} />
              <Stat label="Stale (over 30 days)" value={f.stale} />
            </div>
            <p className="text-sm">
              {f.shortlistedFree
                ? `Next: plan the ${f.shortlistedFree} shortlisted ${ideaNoun(f.shortlistedFree)} into posts (Outputs).`
                : f.tabs.review
                  ? `Next: review ${f.tabs.review} ${ideaNoun(f.tabs.review)} and shortlist the ones you like (Outputs).`
                  : "Nothing waiting. Run Scout for new ideas."}
            </p>
          </section>
        )}
      </LoadGate>
      <LastRun agent={agent} fmt={fmt} />
    </div>
  );
}

/** Scout's Overview: what its ideas list holds now, then its last run. */
export function ScoutOverview(props: DrawerOutputsProps) {
  return useFeatureOn("scout-ideas") ? <ScoutTabsOverview {...props} /> : <LegacyScoutOverview {...props} />;
}

/** Before the redesign (flag off): counts over the ideas the legacy list returns. ponytail: delete with the flag. */
function LegacyScoutOverview({ base, agent }: DrawerOutputsProps) {
  const { data, failed, reload } = useBrandData(base, "opportunities", pickIdeas as (d: never) => Opportunity[]);
  const { fmt } = useBrandTimes(base);
  const c = useMemo(() => (data ? ideaCounts(data) : null), [data]);
  return (
    <div className="flex flex-col gap-4 p-4">
      <LoadGate ready={!!c} failed={failed} what="ideas" onRetry={() => void reload()} rows={3}>
        {c && (
          <section aria-labelledby="scout-ov-h" className="flex flex-col gap-2">
            <h3 id="scout-ov-h" className="text-sm font-semibold">Ideas now</h3>
            <p className="text-xs text-muted-foreground">Current totals across Scout&rsquo;s latest ideas (up to 100), not one run.</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="Ideas found" value={c.all} />
              <Stat label="Recommended by Scout" value={c.recommended} />
              <Stat label="To review" value={c.toReview} />
              <Stat label="Shortlisted" value={c.shortlisted} />
              <Stat label="Planned into posts" value={c.planned} />
              <Stat label="Scout advised hold" value={c.advisedHold} />
              <Stat label="Dismissed by you" value={c.dismissed} />
            </div>
            <p className="text-sm">
              {c.shortlisted
                ? `Next: plan the ${c.shortlisted} shortlisted ${ideaNoun(c.shortlisted)} into posts (Outputs).`
                : c.toReview
                  ? `Next: review ${c.toReview} new ${ideaNoun(c.toReview)} and shortlist the ones you like (Outputs).`
                  : "Nothing waiting. Run Scout for new ideas."}
            </p>
          </section>
        )}
      </LoadGate>
      <LastRun agent={agent} fmt={fmt} />
    </div>
  );
}

/**
 * Reports when the run we started ends; polls the agents list it shares with the drawer.
 * ponytail: reads each agent's latest run only; a newer run of the same agent hides ours, and then nothing is reported.
 */
export function RunWatch({ base, runId, onFailed, onDone }: { base: string; runId: string; onFailed: (why: string) => void; onDone: () => void }) {
  type Run = { id: string; status: string; error?: string | null };
  const pick = useCallback((d: { agents: { lastRun: Run | null }[] }) => d.agents.find((a) => a.lastRun?.id === runId)?.lastRun ?? null, [runId]);
  const run = useBrandData(base, "agents", pick as (d: never) => Run | null).data;
  useEffect(() => {
    if (run?.status === "FAILED") onFailed(run.error || "The agent stopped before finishing. Try again.");
    if (run?.status === "SUCCEEDED") onDone();
  }, [run, onFailed, onDone]);
  return null;
}

/** Scout's Outputs: chooses by the flag `scout-ideas`, the paged list with the lifecycle (idea-list.tsx) or the legacy one. */
export function ScoutOutputs(props: DrawerOutputsProps) {
  return useFeatureOn("scout-ideas") ? <ScoutIdeaList {...props} /> : <LegacyScoutOutputs {...props} />;
}

/**
 * Scout's Outputs before the redesign (flag `scout-ideas` off): the legacy list (its first 100 ideas), PATCH { status }.
 * Its ideas to review, with Shortlist / Dismiss / Back to review, a More menu (Translate), and multi-select. "Plan"
 * opens Create with agents with the selected ideas ticked (none selected: the shortlisted ones), so the plan waits for
 * a review like every workflow's; a workflow takes MAX_WORKFLOW_IDEAS ideas, which the label says. The legacy list
 * returns New, Shortlisted, Dismissed and Planned ideas only (the lifecycle's other statuses are the flag-on list's);
 * there is no Hold action (Hold is Scout's advice only).
 * ponytail: delete with the flag, with LegacyIdeaCard, postByIdea here and pickIdeas.
 */
function LegacyScoutOutputs({ base, perms, onOpenPost }: DrawerOutputsProps) {
  const { data: read, failed, reload } = useBrandData(base, "opportunities", pickIdeas as (d: never) => Opportunity[]);
  // With each idea's status as just changed here, at once. Plan (it starts an agent) goes by what the server has: `read`.
  const { shown: instant, run: instantly } = useInstant<Opportunity["status"]>();
  const data = useMemo(() => (read && instant.size ? read.map((o) => (instant.has(o.id) ? { ...o, status: instant.get(o.id)!.value } : o)) : read), [read, instant]);
  const postByIdea = useBrandData(base, "content", pickPostByIdea as (d: never) => Map<string, string>).data;
  const canDecide = perms.includes("content.create");
  const canPlan = perms.includes("agents.run");
  const canRead = perms.includes("agents.read");
  // Selecting only leads to Plan (Create with agents), which needs agents.run.
  const canSelect = canPlan;
  const [filter, setFilter] = useState<IdeaFilter>("review");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Map<string, TranslatedIdea>>(new Map());
  const [shownTranslated, setShownTranslated] = useState<Set<string>>(new Set());
  const [translating, setTranslating] = useState<string | null>(null);

  // A picked idea that was planned or dismissed since (another tab, a run) drops out of the selection.
  const selected = useMemo(() => new Set((data ?? []).filter((o) => plannableNow(o, Date.now()) && picked.has(o.id)).map((o) => o.id)), [data, picked]);
  const counts = useMemo(() => (data ? ideaCounts(data) : null), [data]);
  const planText = read ? planLabel(read, selected, MAX_WORKFLOW_IDEAS) : null;
  // What Plan takes with nothing selected: the shortlisted ideas no workflow holds (as planLabel counts them).
  const shortlistedFree = (read ?? []).filter((o) => o.status === "SHORTLISTED" && !o.inWorkflow).length;

  function toggle(id: string) {
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function set(id: string, status: "NEW" | "SHORTLISTED" | "DISMISSED") {
    setError(null);
    try {
      await instantly(id, status, () => request(`${base}/opportunities/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) }), reload);
    } catch (e) {
      setError(errorMessage(e, "Couldn't update that idea. Your role may not allow it."));
      // Refused because it changed meanwhile: show what it is now.
      void reload();
    }
  }

  async function translate(id: string) {
    setError(null);
    setTranslating(id);
    try {
      const m = await translateIdeas(base, [id]);
      setTranslations((t) => new Map([...t, ...m]));
      setShownTranslated((s) => new Set(s).add(id));
    } catch (e) {
      setError(errorMessage(e, "Couldn't translate the idea. Try again."));
    } finally {
      setTranslating(null);
    }
  }

  const shown = data ? filterIdeas(data, filter) : [];
  // Kept once shown: the Planner marks its ideas planned, and unmounting the wizard would close its open workflow
  // dialog just as the plan is ready for review. With nothing left to plan, its button is disabled.
  const [barShown, setBarShown] = useState(false);
  const showBar = canPlan && (barShown || !!planText);
  useEffect(() => {
    if (canPlan && planText) setBarShown(true);
  }, [canPlan, planText]);

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-col gap-3 p-4 pb-2">
        <SegmentedRadios label="Show ideas" name="scout-drawer-filter" size="sm" value={filter} onChange={setFilter} options={FILTERS} />
        {counts && (
          <p className="text-xs text-muted-foreground">
            {counts.toReview} to review · {counts.shortlisted} shortlisted · {counts.dismissed} dismissed · {counts.all} in all (Scout&rsquo;s latest ideas)
          </p>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <div className="flex-1">
        <LoadGate ready={!!data} failed={failed} what="ideas" onRetry={() => void reload()} rows={3} className="px-4">
          {shown.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">{EMPTY[filter]}</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {shown.map((o) => (
                <LegacyIdeaCard
                  key={o.id}
                  o={o}
                  t={shownTranslated.has(o.id) ? translations.get(o.id) : undefined}
                  canSelect={canSelect}
                  selected={selected.has(o.id)}
                  onToggle={() => toggle(o.id)}
                  canDecide={canDecide}
                  canRead={canRead}
                  saving={!!instant.get(o.id)?.saving}
                  onSet={(status) => void set(o.id, status)}
                  translating={translating === o.id}
                  onTranslate={() => void translate(o.id)}
                  onShowOriginal={() => setShownTranslated((s) => { const n = new Set(s); n.delete(o.id); return n; })}
                  postId={o.status === "PLANNED" ? postByIdea?.get(o.id) : undefined}
                  onOpenPost={onOpenPost}
                />
              ))}
            </ul>
          )}
        </LoadGate>
      </div>
      {showBar && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-3">
          <span className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
            {selected.size > 0 ? `${selected.size} selected` : `${shortlistedFree} shortlisted`} · the plan waits for your review
            {selected.size > 0 && (
              <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setPicked(new Set())}>
                Clear
              </button>
            )}
          </span>
          <PlanWithAgents base={base} perms={perms} source="web-ideas" ideaIds={selected.size ? [...selected] : undefined} label={planText ?? "Plan ideas"} disabled={!planText} />
        </div>
      )}
    </div>
  );
}

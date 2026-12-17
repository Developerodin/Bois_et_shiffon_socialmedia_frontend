"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, Folder, Loader2, RefreshCw } from "lucide-react";
import { ServiceUnavailable } from "@/components/agents/service-unavailable";
import {
  fetchContextDocs,
  ProblemError,
  startResearch,
  type ContextDocEntry,
  type ContextDocKind,
  type ContextDocsResponse,
} from "@/components/context/api";
import { CompetitorBlock } from "@/components/context/competitor-block";
import { COLUMNS, ContextHeader, ContextLoading, SIDE_CARD, STATUS_ROW } from "@/components/context/context-skeleton";
import { DocPane } from "@/components/context/doc-pane";
import { docState, DocStateBadge } from "@/components/context/doc-state";
import { guardedNavigate } from "@/components/context/unsaved";
import { useRunPrice } from "@/components/shell/use-plan-credits";
import { Button } from "@/components/ui/button";
import { loadPlanCredits, withPrice } from "@/lib/plan-credits";
import { cn } from "@/lib/utils";
import { ListRow } from "@/components/ui/list-row";
import { useReveal } from "@/components/ui/skeleton";
import { isRunCancelled } from "@/components/languages/languages";
import { safeHttpUrl } from "@/shared";

// Poll only while research is in flight; one manager per brand makes 3s cheap.
const RESEARCH_POLL_MS = 3000;
// No docs could be loaded: try again on this interval (the banner says it retries automatically).
const RETRY_MS = 15_000;

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: ContextDocsResponse }
  | { kind: "forbidden" }
  | { kind: "error" };

const RESEARCH_LABEL = {
  QUEUED: "Research queued",
  RUNNING: "Research agent is reading your site",
  SUCCEEDED: "Research finished",
  FAILED: "Research failed",
} as const;

/** `perms`: the person's permissions on this brand, from the shell. */
type Props = { workspaceId: string; brandId: string; brandName: string; website: string | null; perms: string[] };

export function ContextBoard({ workspaceId, brandId, brandName, website, perms }: Props) {
  // Hide what this role can't do (the server refuses it anyway).
  const can = (p: string) => perms.includes(p);
  // The Overview's rule for its competitors (analytics.read), and the list's own route needs brand.read.
  const seesCompetitors = can("analytics.read") && can("brand.read");
  const researchPrice = useRunPrice(workspaceId, "research");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  // On each part, not on the whole: the competitors still load their own list by then.
  const reveal = useReveal(state.kind === "loading");
  const [selected, setSelected] = useState<ContextDocKind>(
    "product-information",
  );
  const [rerun, setRerun] = useState<{
    pending: boolean;
    error: string | null;
  }>({
    pending: false,
    error: null,
  });

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const data = await fetchContextDocs(workspaceId, brandId, signal);
        setState({ kind: "ready", data });
      } catch (err) {
        if (signal?.aborted) return;
        // A 403 is the role, not an outage: no retry banner, no polling.
        if (err instanceof ProblemError && err.status === 403) {
          setState({ kind: "forbidden" });
          return;
        }
        console.error("[context] failed to load docs", err);
        // Keep showing stale data if a background poll fails.
        setState((prev) => (prev.kind === "ready" ? prev : { kind: "error" }));
      }
    },
    [workspaceId, brandId],
  );

  const researchStatus =
    state.kind === "ready" ? state.data.research?.status : undefined;
  const researchActive =
    researchStatus === "QUEUED" || researchStatus === "RUNNING";

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // One load at a time from the poll and Retry now: a tick is skipped while one is still running.
  const inFlight = useRef(false);
  const loadOnce = useCallback(
    async (signal?: AbortSignal) => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        await load(signal);
      } finally {
        inFlight.current = false;
      }
    },
    [load],
  );

  // Poll while research runs, and keep retrying while the docs couldn't be loaded at all.
  const pollMs = researchActive ? RESEARCH_POLL_MS : state.kind === "error" ? RETRY_MS : null;
  useEffect(() => {
    if (!pollMs) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      await loadOnce(controller.signal);
      if (!controller.signal.aborted)
        timer = setTimeout(tick, pollMs);
    };
    timer = setTimeout(tick, pollMs);
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [pollMs, loadOnce]);

  async function onRerun() {
    setRerun({ pending: true, error: null });
    try {
      const { run } = await startResearch(workspaceId, brandId);
      setState((prev) =>
        prev.kind === "ready"
          ? {
              kind: "ready",
              data: {
                ...prev.data,
                research: { runId: run.id, status: run.status },
              },
            }
          : prev,
      );
      setRerun({ pending: false, error: null });
      void loadPlanCredits(workspaceId, true);
    } catch (err) {
      setRerun({
        pending: false,
        error: isRunCancelled(err)
          ? null
          : err instanceof ProblemError && err.status === 403
            ? "You do not have permission to run research for this brand."
            : err instanceof ProblemError
              ? err.message
              : "Could not start research.",
      });
    }
  }

  function onDocChanged(entry: ContextDocEntry) {
    setState((prev) =>
      prev.kind === "ready"
        ? {
            kind: "ready",
            data: {
              ...prev.data,
              docs: prev.data.docs.map((d) =>
                d.kind === entry.kind ? entry : d,
              ),
            },
          }
        : prev,
    );
  }

  const docs = state.kind === "ready" ? state.data.docs : [];
  const confirmedCount = docs.filter((d) => d.confirmed).length;
  const current = docs.find((d) => d.kind === selected) ?? docs[0];
  const site = safeHttpUrl(website);
  const choose = (kind: ContextDocKind) => kind !== current?.kind && guardedNavigate(() => setSelected(kind));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <ContextHeader />

      {state.kind === "loading" ? (
        <ContextLoading run={can("agents.run")} competitors={seesCompetitors} />
      ) : state.kind === "forbidden" ? (
        <p role="status" className="rounded-card border border-card-line bg-card px-4 py-3 text-sm text-muted-foreground">
          Your role doesn&rsquo;t include the business context.
        </p>
      ) : state.kind === "error" ? (
        <ServiceUnavailable onRetry={() => void loadOnce()} />
      ) : (
        <>
          {/* One row: where Research is, how much is reviewed, and the next step. */}
          <div className={cn(STATUS_ROW, reveal)}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              <span className="flex items-center gap-2" aria-live="polite">
                {researchActive ? (
                  <Loader2
                    className="size-4 animate-spin text-primary motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 rounded-full",
                      researchStatus === "FAILED"
                        ? "bg-destructive"
                        : researchStatus === "SUCCEEDED"
                          ? "bg-success"
                          : "bg-muted-foreground",
                    )}
                  />
                )}
                {researchStatus
                  ? RESEARCH_LABEL[researchStatus]
                  : "Research has not run yet"}
              </span>
              <span className="text-xs text-muted-foreground">
                <span className="text-foreground">{confirmedCount}</span> of{" "}
                {docs.length || 5} reviewed
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {can("agents.run") ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void onRerun()}
                disabled={rerun.pending || researchActive}
              >
                <RefreshCw
                  className={cn(
                    rerun.pending && "animate-spin motion-reduce:animate-none",
                  )}
                />
                {withPrice("Re-run research", researchPrice)}
              </Button>
              ) : null}
              {researchStatus === "SUCCEEDED" ? (
                <Button asChild size="sm">
                  <Link href="/">
                    Get post ideas <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}
            </div>
            {rerun.error ? (
              <span role="alert" className="w-full text-right text-xs text-destructive">
                {rerun.error}
              </span>
            ) : null}
          </div>

          <div className="@container">
          <div className={COLUMNS}>
            <div className={SIDE_CARD}>
              <div className={cn("min-w-0", reveal)}>
                <h2 className="break-words text-card-title">{brandName}</h2>
                {site ? (
                  <a href={site.href} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 rounded py-1 text-meta text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
                    <span className="truncate">{site.hostname.replace(/^www\./, "")}</span>
                    <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                  </a>
                ) : null}
              </div>

              {/* Stacked over the document: a compact select. */}
              <label className={cn("flex flex-col gap-1.5 text-sm @2xl:hidden", reveal)}>
                <span className="text-section">Source documents</span>
                <select
                  value={current?.kind}
                  onChange={(e) => choose(e.target.value as ContextDocKind)}
                  className="h-10 rounded-control border border-control bg-card px-3 text-sm pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {docs.map((d) => (
                    <option key={d.kind} value={d.kind}>
                      {d.title} ({docState(d).label})
                    </option>
                  ))}
                </select>
              </label>

              {/* Beside it: the list. */}
              <nav aria-labelledby="context-docs-h" className={cn("hidden flex-col gap-2 @2xl:flex", reveal)}>
                <h3 id="context-docs-h" className="text-section">Source documents</h3>
                {/* The rows reach into the padding, so their text lines up with the headings. */}
                <ul className="-mx-3 flex flex-col gap-1">
                  {docs.map((d) => (
                    <ListRow
                      key={d.kind}
                      selected={d.kind === current?.kind}
                      onSelect={() => choose(d.kind)}
                      leading={<Folder aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
                      trailing={<span aria-hidden="true" className="flex"><DocStateBadge entry={d} /></span>}
                    >
                      {d.title}
                      {/* The badge sits beside the button: its words go in the button's name too. */}
                      <span className="sr-only">, {docState(d).label}</span>
                    </ListRow>
                  ))}
                </ul>
              </nav>

              {seesCompetitors ? <CompetitorBlock workspaceId={workspaceId} brandId={brandId} /> : null}
            </div>

            {current ? (
              // Around the pane, which is new for each document: only the first one fades in.
              <div className={cn("min-w-0", reveal)}>
                <DocPane
                  key={current.kind}
                  entry={current}
                  workspaceId={workspaceId}
                  brandId={brandId}
                  researchActive={researchActive}
                  canEdit={can("context.edit")}
                  canConfirm={can("context.confirm")}
                  onChanged={onDocChanged}
                  onStale={() => void load()}
                />
              </div>
            ) : null}
          </div>
          </div>
        </>
      )}
    </div>
  );
}

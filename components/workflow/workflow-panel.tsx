"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { LoaderCircle, Package, X } from "lucide-react";
import { ensureWorkLanguage, isRunCancelled } from "@/components/languages/languages";
import { thumbUrl } from "@/components/products/api";
import { price } from "@/components/products/products-board";
import { errorMessage, type Connection } from "@/components/settings/api";
import { useBrandTimes, type BrandTimes } from "@/components/shell/brand-zone";
import { useRunPrice } from "@/components/shell/use-plan-credits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { hushWorkflow } from "@/components/ui/toast";
import { approveGate, approveIdeas, cancelWorkflow, retryWorkflow, useWorkflow, workflowUrl } from "@/components/workflow/api";
import { PlanPostControls, type PlanEdit } from "@/components/workflow/plan-post-edit";
import { PushOffer } from "@/components/workflow/push-offer";
import { WorkflowActivityFeed } from "@/components/workflow/workflow-activity-feed";
import { WorkflowProgressLoading, WorkflowProgressView } from "@/components/workflow/workflow-progress";
import { ChangeDateButton } from "@/components/workspace/post-date-field";
import { BriefRows } from "@/components/workspace/post-review/brief-section";
import { fetchShared, useBrandData } from "@/components/workspace/use-job";
import { groupBy } from "@/lib/agent-drawer";
import { calendarHref, isAwaiting } from "@/lib/calendar-filter";
import { loadPlanCredits, withPrice, workspaceIdOf } from "@/lib/plan-credits";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import { STOCK } from "@/components/products/stock-words";
import { defaultKept, FIRST_ACCOUNT, firstAccountPost, gateOf, noProductNote, postLimit, productsChanged, retryTarget, workflowStatusLabel } from "@/lib/workflow";
import { closeCopy, doneSummary, STAGE_NAME } from "@/lib/workflow-progress";
import { MAX_WORKFLOW_IDEAS, MAX_WORKFLOW_POSTS, type WorkflowIdeaView, type WorkflowPostView, type WorkflowProductView, type WorkflowReview, type WorkflowStatus, type WorkflowView } from "@/shared";

const DECISION: Record<WorkflowIdeaView["decision"], { label: string; tone: "good" | "warn" | "muted" }> = {
  RECOMMEND: { label: "Recommended", tone: "good" },
  HOLD: { label: "Scout advises hold", tone: "warn" },
  REJECT: { label: "Scout advises skip", tone: "muted" },
};
const channelName = (c: string) => CHANNEL_LABEL[c] ?? c;
// Module-level: useBrandData restarts its polling when `pick` changes.
type WorkflowPost = { id: string; status: string; workflowId?: string | null };
const pickPosts = (d: { items: WorkflowPost[] }) => d.items;
const pickConns = (d: { connections: Connection[] }) => d.connections;

/** The header's status pill: restrained, its colour on its dot only. */
const STATUS_TONE: Record<WorkflowStatus, Tone> = {
  DRAFT: "muted", SCOUTING: "info", PLANNING: "info", RUNNING: "info", REVIEW_IDEAS: "warn", REVIEW_PLAN: "warn", REVIEW_BRIEFS: "warn",
  DONE: "good", NEEDS_ATTENTION: "warn", FAILED: "bad", CANCELLED: "muted",
};
const END_NOTE: Partial<Record<WorkflowView["status"], string>> = {
  NEEDS_ATTENTION: "It stopped short: an agent found nothing to do (Scout no new ideas, or the Planner nothing to plan), today's AI allowance ran out, or a draft was blocked by its check. Open the calendar to see its posts, or cancel it and start again.",
  FAILED: "An agent's run failed.",
  CANCELLED: "This workflow was cancelled. Drafts already written stay; posts not yet written were cancelled.",
};

/** Under a stopped workflow's failed or unfinished step (retryTarget): what Try again does. A paid run's credits came back on failure
 * (the stage's refunded: a free run, or one that delivered work, has none to give back). */
const RETRY_NOTE = "Try again restarts that step; the steps after it follow. Or cancel the workflow.";
const PAID_FAILED = "Its credits were given back.";
/** A stopped workflow keeps its ideas (no other plan can take them) until it is retried or cancelled. */
const HELD_IDEAS = "Its ideas stay with it until you try again or cancel.";

/** A workflow that carried on posts already planned gives its unwritten posts back on cancel (server: cancelWorkflow). */
const CANCELLED_CARRY_ON = "This workflow was cancelled. Drafts already written stay; the other posts are back on your calendar as they were.";

function ProductChip({ p, reason, onRemove }: { p: WorkflowProductView | undefined; reason?: string; onRemove?: () => void }) {
  if (!p) return null;
  return (
    <li className="flex max-w-full items-center gap-1.5 rounded-full border border-border bg-muted/40 py-0.5 pr-1 pl-0.5 text-xs" title={reason ? `Why: ${reason}` : undefined}>
      {p.imageUrl ? (
        <img src={thumbUrl(p.imageUrl, 48)} alt="" loading="lazy" className="size-6 shrink-0 rounded-full bg-muted object-cover" />
      ) : (
        <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Package className="size-3.5" /></span>
      )}
      <span className="min-w-0 truncate">{p.name}</span>
      <span className="shrink-0 text-muted-foreground">{[price(p) === "—" ? null : price(p), STOCK[p.state] ?? p.state].filter(Boolean).join(" · ")}</span>
      {onRemove ? (
        <button type="button" onClick={onRemove} aria-label={`Remove ${p.name} from this idea`} className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <X aria-hidden className="size-3.5" />
        </button>
      ) : (
        <span className="w-1" />
      )}
    </li>
  );
}

/** The ideas Scout found: keep up to five, each with the products it named (removable unless the posts are brand-only). */
function IdeasReview({ review, limit, kept, setKept, productsOf, setProductsOf, canRun }: {
  review: WorkflowReview; limit: ReturnType<typeof postLimit>; kept: string[]; setKept: (k: string[]) => void;
  productsOf: Record<string, string[]>; setProductsOf: (p: Record<string, string[]>) => void; canRun: boolean;
}) {
  const product = new Map(review.products.map((p) => [p.id, p]));
  const full = kept.length >= MAX_WORKFLOW_IDEAS;
  if (!review.ideas.length) return <p className="text-sm text-muted-foreground">Scout left no ideas in this workflow.</p>;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-sm">
        Keep the ideas worth planning, up to {MAX_WORKFLOW_IDEAS}. <span className="text-muted-foreground">{kept.length} kept. The others stay in your ideas list.</span>
      </legend>
      {limit && (
        <p className="text-xs text-muted-foreground">
          This workflow plans at most {limit.total} post{limit.total === 1 ? "" : "s"} ({limit.perDestination} per destination). Ideas that get no post stay in your ideas list to plan another time.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {review.ideas.map((idea) => {
          const on = kept.includes(idea.id);
          const ids = productsOf[idea.id] ?? idea.productIds;
          return (
            <li key={idea.id} className={cn("rounded-lg border p-3", on ? "border-control" : "border-border")}>
              <label className="flex cursor-pointer items-start gap-3 has-[:disabled]:cursor-not-allowed">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={on} disabled={!canRun || (!on && full)} onChange={() => setKept(on ? kept.filter((k) => k !== idea.id) : [...kept, idea.id])} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{idea.title}</span>
                    <StatusBadge quiet tone={DECISION[idea.decision].tone}>{DECISION[idea.decision].label}</StatusBadge>
                  </span>
                  <span className="text-sm text-muted-foreground">{idea.angle}</span>
                  <span className="text-xs text-muted-foreground">
                    Why: {idea.reason}
                    {idea.timing ? ` · When: ${idea.timing}` : ""}
                    {idea.channels.length ? ` · ${idea.channels.map(channelName).join(", ")}` : ""}
                  </span>
                </span>
              </label>
              {ids.length > 0 && (
                <ul aria-label={`Products for ${idea.title}`} className="mt-2 flex flex-wrap gap-1.5 pl-7">
                  {ids.map((pid) => (
                    <ProductChip key={pid} p={product.get(pid)} reason={idea.productReasons[pid]} onRemove={canRun ? () => setProductsOf({ ...productsOf, [idea.id]: ids.filter((x) => x !== pid) }) : undefined} />
                  ))}
                </ul>
              )}
              {idea.productIds.length > 0 && !ids.length && <p className="mt-2 pl-7 text-xs text-muted-foreground">No product: a brand post.</p>}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

const CAN_EDIT: readonly string[] = ["content.create"];

/** The plan's or the briefs' posts, by channel: date, account, idea, products, what it will say, and the whole brief once written.
 * `edit` (the plan, agents.run): each post can be changed or removed before approving. */
function PostsReview({ review, input, accounts, fmt, edit }: { review: WorkflowReview; input: WorkflowView["input"]; accounts: Map<string, string>; fmt: BrandTimes["fmt"]; edit?: Omit<PlanEdit, "products"> }) {
  const product = new Map(review.products.map((p) => [p.id, p]));
  if (!review.posts.length) {
    return <p className="text-sm text-muted-foreground">{edit ? "Every post was removed from this plan, so there is nothing to approve. Cancel the workflow, or start a new one." : "No posts are waiting at this step."}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {groupBy(review.posts, (p) => p.channel).map((g) => (
        <div key={g.key} className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">{channelName(g.key)} · {g.items.length}</p>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {g.items.map((p: WorkflowPostView) => (
              <li key={p.id} className="flex flex-col gap-1 px-3 py-2.5">
                <p className="text-sm">{p.title}</p>
                <p className="text-xs text-muted-foreground">
                  {edit ? (
                    // The server checks this person's right to it; a save answers with the workflow's own fresh read.
                    <ChangeDateButton base={edit.base} item={p} perms={CAN_EDIT} text={p.scheduledFor ? fmt(p.scheduledFor) : "No free day in the next 30 days"} onSaved={() => void fetchShared(workflowUrl(edit.base, edit.w.id), true).catch(() => undefined)} />
                  ) : p.scheduledFor ? fmt(p.scheduledFor) : "No free day in the next 30 days"}
                  {" · "}
                  {p.connectionId ? (accounts.get(p.connectionId) ?? "Connected account") : firstAccountPost(input, p.channel) ? FIRST_ACCOUNT : "Draft only or posted by hand"}
                  {p.ideaTitle ? ` · Idea: ${p.ideaTitle}` : ""}
                </p>
                {review.gate === "plan" && p.brief?.angle && <BriefRows rows={[["What it will say", p.brief.angle]]} />}
                {review.gate === "briefs" && p.brief && (
                  <BriefRows
                    rows={[["Goal", p.brief.goal], ["Audience", p.brief.audience], ["Message", p.brief.keyMessage], ["Call to action", p.brief.cta], ["Visual", p.brief.visual]]}
                    questions={p.brief.questions}
                  />
                )}
                {p.productIds.length > 0 ? (
                  <ul aria-label="Products" className="flex flex-wrap gap-1.5">
                    {p.productIds.map((pid) => <ProductChip key={pid} p={product.get(pid)} />)}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">{edit ? noProductNote(edit.w.input.productMode) : "Brand post: no product."}</p>
                )}
                {edit && <PlanPostControls post={p} edit={{ ...edit, products: product }} />}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * One content workflow in its dialog: the header (title, status, the dialog's X), its progress (WorkflowProgressView:
 * the agent at work, the stage, the stages done, the five stages) and, when it waits for a person, the review of that
 * step's whole batch with one Approve (the owner's rule: one approval after each agent). Ideas (REVIEW_IDEAS): keep
 * some, drop products; approving starts the Planner (paid). Plan (REVIEW_PLAN) and briefs (REVIEW_BRIEFS): approve the
 * batch. Polls while an agent works. Approving, retrying and cancelling need agents.run (`canRun`); others only see it.
 * `accounts`: connection id → name, to name a post's account and the destinations.
 * Closing (`onClose`: Continue in background, the X, Escape, a click outside) only hides the dialog: nothing here sends
 * a cancel or an approval on close or unmount, and no request is tied to the dialog's life. Cancel is its own button,
 * confirmed. `focusClose`: focus the close button on mount (the wizard, whose Start button just went away).
 */
export function WorkflowPanel({ base, workflowId, canRun, accounts, onClose, focusClose }: { base: string; workflowId: string; canRun: boolean; accounts: Map<string, string>; onClose: () => void; focusClose?: boolean }) {
  const { data: w, failed, reload } = useWorkflow(base, workflowId);
  const { fmt } = useBrandTimes(base);
  const workspaceId = workspaceIdOf(base);
  const planPrice = useRunPrice(canRun ? workspaceId : null, "planner");
  const retry = w ? retryTarget(w) : null;
  const retryStage = retry && w?.stages.find((s) => s.stage === retry.stage);
  const retryPrice = useRunPrice(canRun && retry?.paid ? workspaceId : null, retry?.stage ?? "planner");
  const [busy, setBusy] = useState<"approve" | "cancel" | "retry" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [kept, setKept] = useState<string[] | null>(null);
  const [productsOf, setProductsOf] = useState<Record<string, string[]>>({});
  // The plan's review: the post whose editor is open, and whether a post's edit is being sent (Approve waits for both).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingPost, setSavingPost] = useState(false);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const confirming = useRef(false);
  const review = w?.review;
  useEffect(() => hushWorkflow(workflowId), [workflowId]);
  // The ideas Scout recommends, ticked once when the review first arrives.
  useEffect(() => {
    if (review?.gate === "ideas" && kept === null) setKept(defaultKept(review.ideas, MAX_WORKFLOW_IDEAS));
  }, [review, kept]);
  // Keep it: focus goes back to Cancel workflow, which the confirmation replaced.
  useEffect(() => {
    if (confirming.current && !confirmCancel) cancelButton.current?.focus();
    confirming.current = confirmCancel;
  }, [confirmCancel]);

  const gate = w ? gateOf(w.status) : null;
  // A post's account can be changed at the plan: the brand's connections (null when the role can't read them).
  const posts = useBrandData(base, "content", pickPosts as (d: never) => WorkflowPost[], w?.status === "DONE").data;
  const conns = useBrandData(base, "connections", pickConns as (d: never) => Connection[], canRun && gate === "plan");
  const close = closeCopy(w?.status ?? "SCOUTING", canRun);
  const header = (
    <DialogHeader>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <DialogTitle>Create with agents</DialogTitle>
        {w && <StatusBadge quiet tone={STATUS_TONE[w.status]}>{workflowStatusLabel(w, canRun)}</StatusBadge>}
      </div>
      <DialogDescription>Your agents work stage by stage and stop for {canRun ? "your " : ""}approval after each batch.</DialogDescription>
    </DialogHeader>
  );

  if (!w) {
    return (
      <>
        {header}
        {failed ? (
          <div role="alert" className="flex items-center justify-between gap-3 text-sm">
            <span className="text-destructive">Couldn&rsquo;t load this workflow.</span>
            <Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>
          </div>
        ) : (
          <WorkflowProgressLoading />
        )}
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={onClose} autoFocus={focusClose}>{failed ? "Close" : close.button}</Button>
        </div>
      </>
    );
  }
  // A stopped workflow holds the ideas it plans (a carried-on one has none of its own).
  const holdsIdeas = (w.status === "FAILED" || w.status === "NEEDS_ATTENTION") && w.input.start !== "brief";

  async function act(kind: "approve" | "cancel" | "retry") {
    if (!w || (kind === "approve" && !gate) || (kind === "retry" && !retry)) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "cancel") await cancelWorkflow(base, w.id);
      else if (kind === "retry" && retry) {
        // As a start: the team language first; the answer is read again (patch), and the agents strip sees the run.
        await ensureWorkLanguage(base);
        await retryWorkflow(base, w.id, retry.stage);
        if (retry.paid && workspaceId) void loadPlanCredits(workspaceId, true);
        void fetchShared(`${base}/agents`, true).catch(() => undefined);
      }
      else if (gate === "ideas") {
        await ensureWorkLanguage(base);
        const ideas = (kept ?? []).map((id) => {
          const original = review?.ideas.find((i) => i.id === id)?.productIds ?? [];
          const now = productsOf[id];
          return now && productsChanged(original, now) ? { id, productIds: now } : { id };
        });
        await approveIdeas(base, w.id, ideas);
        if (workspaceId) void loadPlanCredits(workspaceId, true);
      } else if (gate) await approveGate(base, w.id, gate);
      setConfirmCancel(false);
    } catch (e) {
      if (!isRunCancelled(e)) setError(errorMessage(e, kind === "cancel" ? "Couldn't cancel the workflow. Try again." : kind === "retry" ? "Couldn't restart the step. Try again." : "Couldn't approve. Try again."));
    } finally {
      setBusy(null);
    }
  }

  const approveLabel: ReactNode =
    gate === "ideas"
      ? withPrice(`Plan ${kept?.length ?? 0} idea${kept?.length === 1 ? "" : "s"}`, planPrice)
      : gate === "plan" ? `Approve the plan (${review?.posts.length ?? 0} post${review?.posts.length === 1 ? "" : "s"})` : "Approve the briefs";
  const approveNote =
    gate === "ideas" ? "The Planner then turns them into dated posts for your review." : gate === "plan" ? "The Brief writer then writes a brief for each post, for your review." : "The Creator then writes each draft and Quality checks it; each post then waits for your approval.";
  const cancellable = canRun && w.status !== "CANCELLED" && w.status !== "DONE";
  const canApprove = canRun && !!gate && !!review;
  // Why Approve can't be pressed at the plan yet: a post's change is open or being saved, or every post was removed.
  const approveWait =
    gate !== "plan" ? null
    : savingPost ? "Saving your change…"
    : editingId && review?.posts.some((p) => p.id === editingId) ? "Save or close the post you are changing first."
    : review && !review.posts.length ? "Nothing left to approve."
    : null;
  const canRetry = canRun && !!retry;
  // One black button: Approve or Try again when there is one, else the close button.
  const reviewDrafts = w.status === "DONE" && doneSummary(w).ready > 0;
  // The first of its drafts opens beside the calendar; until the posts are read (or past the list's cap) only the filter.
  const firstDraft = reviewDrafts ? posts?.find((p) => p.workflowId === workflowId && isAwaiting(p))?.id : undefined;
  const closeVariant = canApprove || canRetry || reviewDrafts ? "outline" : "default";

  return (
    <>
      {header}
      <div className="flex min-w-0 flex-col gap-4">
        {/* Keyed by workflow: switching workflows starts a fresh view, so no one-shot animation compares two workflows. */}
        <WorkflowProgressView key={w.id} w={w} canRun={canRun} accounts={accounts} feed={<WorkflowActivityFeed base={base} w={w} />} />

        {retry ? (
          <div className="flex flex-col gap-1 text-sm">
            <p className="font-medium">{retryStage?.state === "failed" ? "Failed" : "Unfinished"} step: {STAGE_NAME[retry.stage]}.{retryStage?.refunded ? ` ${PAID_FAILED}` : ""}</p>
            {canRun && <p className="text-muted-foreground">{RETRY_NOTE}</p>}
            {holdsIdeas && <p className="text-muted-foreground">{HELD_IDEAS}</p>}
          </div>
        ) : (
          END_NOTE[w.status] && (
            <p className="text-sm text-muted-foreground">
              {w.status === "CANCELLED" && w.input.start === "brief" ? CANCELLED_CARRY_ON : END_NOTE[w.status]}
              {w.status === "FAILED" && w.stages.some((s) => s.refunded) ? ` ${PAID_FAILED}` : ""}
              {holdsIdeas ? ` ${HELD_IDEAS}` : ""}
            </p>
          )
        )}
        {w.status === "NEEDS_ATTENTION" && (
          <Link href={calendarHref({ status: "toWrite" })} className="text-sm font-medium text-primary-strong underline-offset-2 hover:underline">
            Open the calendar
          </Link>
        )}

        {gate && !review && <p className="text-sm text-muted-foreground">Loading what to review…</p>}
        {gate === "ideas" && review && <IdeasReview review={review} limit={postLimit(w.input)} kept={kept ?? []} setKept={setKept} productsOf={productsOf} setProductsOf={setProductsOf} canRun={canRun} />}
        {gate === "plan" && w.limitReached && <p className="text-sm">This plan stopped at {MAX_WORKFLOW_POSTS} posts. Ideas without a post went back to your list.</p>}
        {(gate === "plan" || gate === "briefs") && review && (
          <PostsReview
            review={review}
            input={w.input}
            accounts={accounts}
            fmt={fmt}
            edit={gate === "plan" && canRun ? { base, w, conns: conns.failed ? null : conns.data, openId: editingId, setOpenId: setEditingId, saving: savingPost || busy !== null, setSaving: setSavingPost } : undefined}
          />
        )}

        <PushOffer workflowId={w.id} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {/* Stays in view under a long review: it covers the dialog's bottom padding so nothing scrolls under it. */}
        <div className="sticky -bottom-6 -mx-6 -mb-6 flex flex-col gap-2 border-t border-border bg-card px-6 pt-3 pb-6 sm:-bottom-8 sm:-mx-8 sm:-mb-8 sm:px-8 sm:pb-8">
          {canApprove && <p className="text-xs text-muted-foreground">{approveWait ?? approveNote}</p>}
          {confirmCancel ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="mr-auto text-sm">Cancel the whole workflow? Posts not yet written are cancelled.</span>
              <Button size="sm" variant="outline" onClick={() => setConfirmCancel(false)} disabled={busy !== null} autoFocus>Keep it</Button>
              <Button size="sm" variant="destructive" onClick={() => void act("cancel")} disabled={busy !== null}>
                {busy === "cancel" && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
                Cancel workflow
              </Button>
            </div>
          ) : (
            <>
              {close.note && <p className="text-xs text-muted-foreground">{close.note}</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {cancellable && (
                  <Button ref={cancelButton} size="sm" variant="ghost" className="mr-auto" onClick={() => setConfirmCancel(true)} disabled={busy !== null}>Cancel workflow</Button>
                )}
                <Button size="sm" variant={closeVariant} onClick={onClose} autoFocus={focusClose}>{close.button}</Button>
                {reviewDrafts && (
                  <Button size="sm" asChild>
                    {/* Closed as it goes: on the calendar the link changes only the address, and the dialog would stay over the post. */}
                    <Link href={calendarHref({ status: "awaiting" }, firstDraft)} onClick={onClose}>Review drafts</Link>
                  </Button>
                )}
                {canRetry && retry && (
                  <Button size="sm" onClick={() => void act("retry")} disabled={busy !== null}>
                    {busy === "retry" && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
                    {withPrice("Try again", retry.paid ? retryPrice : null)}
                  </Button>
                )}
                {canApprove && review && (
                  <Button size="sm" onClick={() => void act("approve")} disabled={busy !== null || !!approveWait || (gate === "ideas" ? !kept?.length : !review.posts.length)}>
                    {busy === "approve" && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
                    {approveLabel}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** The workflow panel in a dialog: opened from the workflow card (Review, Open), Past workflows or a link (?workflow=). */
export function WorkflowDialog({ base, workflowId, canRun, accounts, open, onOpenChange }: { base: string; workflowId: string; canRun: boolean; accounts: Map<string, string>; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="wf-dialog sm:max-w-2xl" overlayClassName="wf-scrim">
        <WorkflowPanel base={base} workflowId={workflowId} canRun={canRun} accounts={accounts} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

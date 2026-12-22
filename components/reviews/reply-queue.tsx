"use client";

import { useCallback, useId, useState } from "react";
import { replyFits, replyStateLine, Stars } from "@/components/reviews/review-card";
import { ApiError, errorMessage } from "@/components/settings/api";
import { ConfirmDialog, ListSkeleton, LoadError, formatDate, useLoad } from "@/components/settings/shared";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Textarea } from "@/components/ui/textarea";
import { brandApi, useReloadOnFocus } from "@/lib/data-api";
import { REPLY_MAX_BYTES, replyApi, replyBytes, type ReplyGroup, type ReplyRow } from "@/lib/google-business";
import { bothTimes, type Zones } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";

const GROUPS: readonly { value: ReplyGroup; label: string }[] = [
  { value: "queue", label: "Waiting for approval" },
  { value: "sent", label: "Sent by the app" },
  { value: "problems", label: "Problems" },
];

const EMPTY: Record<ReplyGroup, string> = {
  queue: "No replies are waiting. New drafts show here after the daily sync.",
  sent: "The app hasn't posted any replies yet.",
  problems: "No problems.",
};

/** The line saying the 409: the row moved on (another person, or a job) since this list was read. */
export const CHANGED = "This reply changed. Refresh.";
/** The server's 409 while replies are off (review-reply-queue.ts): a fresh read can't help, so no Refresh. */
export const REPLIES_OFF = "Review replies are off. Turn them on in Reply settings first.";

const isRejected = (r: Pick<ReplyRow, "reason">) => r.reason === "rejected" || !!r.reason?.startsWith("rejected:");

/**
 * What a person may do with a row, as the server allows it (server/google/review-reply-queue.ts). UNKNOWN and POSTING
 * wait until they are stuck (15 min): before that the app is still finding out whether Google took the reply.
 */
export function replyActions(r: Pick<ReplyRow, "status" | "reason" | "draft" | "stuck">): { edit: boolean; approve: boolean; skip: boolean } {
  const waiting = (r.status === "UNKNOWN" || r.status === "POSTING") && r.stuck;
  const failed = r.status === "FAILED";
  return {
    edit: r.status === "DRAFTED" || r.status === "APPROVED" || (failed && r.reason !== "ai"),
    approve: !!r.draft && (r.status === "DRAFTED" || waiting || (failed && r.reason !== "ai" && !isRejected(r))),
    skip: r.status === "DRAFTED" || r.status === "APPROVED" || failed || waiting,
  };
}

/** Fixed texts for why a reply wasn't posted (the server's reason words). Google's own wording is never shown. */
const FAILED_WHY: Record<string, string> = {
  ai: "The AI couldn't write a draft for this review. Reply by hand in the list below, or skip it.",
  refused: "Google refused this reply. Edit it and approve it again.",
  reconnect: "The Google connection needs to be connected again. Then approve this reply again.",
  busy: "Google was too busy to take this reply. Approve it again later.",
  unknown: "We couldn't confirm this reply. Check it on Google, then post again or skip.",
  not_started: "Posting didn't start. Nothing was posted. Approve it again.",
};

/** The status line under a row (plain words, no colour-only cue). */
export function replyStatusLine(r: ReplyRow, zones: Zones, now = Date.now()): { tone: "muted" | "warning" | "error"; text: string } {
  switch (r.status) {
    case "DRAFTED":
      // The final AI check before an automatic send didn't clear it (server reason final_check:<code>).
      if (r.reason?.startsWith("final_check")) return { tone: "warning", text: "The app's last check before posting stopped this automatic reply. Read it before you approve it." };
      return { tone: "muted", text: r.mode === "AUTO" ? "Drafted for an automatic reply, now waiting for a person to approve it." : "Waiting for approval." };
    case "APPROVED":
      if (r.mode === "AUTO" && r.dueAt && Date.parse(r.dueAt) > now) return { tone: "muted", text: `Posts automatically at ${bothTimes(r.dueAt, zones, "dayTime")} unless you skip or edit it.` };
      return { tone: "muted", text: "Approved. Posting it now." };
    case "POSTING":
    case "UNKNOWN":
      return r.stuck
        ? { tone: "warning", text: "We couldn't confirm this reply. Check it on Google, then post again or skip." }
        : { tone: "muted", text: "Sent. Google didn't confirm yet; we'll check in a few minutes." };
    case "POSTED": {
      const state = r.googleState ? replyStateLine({ state: r.googleState }) : null;
      const how = r.mode === "AUTO" ? "Posted automatically" : r.mode === "MANUAL" ? "Posted from the reply box" : "Approved and posted";
      return { tone: "muted", text: `${how}${r.postedAt ? ` on ${formatDate(r.postedAt, zones)}` : ""}.${state ? ` ${state.text}` : ""}` };
    }
    case "FAILED":
      if (isRejected(r)) {
        const violation = r.reason?.split(":")[1];
        return { tone: "error", text: replyStateLine({ state: "REJECTED", policyViolation: violation ?? null })?.text ?? "" };
      }
      return { tone: "error", text: FAILED_WHY[r.reason ?? ""] ?? "This reply wasn't posted. Edit it and approve it again, or skip it." };
    case "SKIPPED":
      return r.reason === "edited"
        ? { tone: "warning", text: "The reviewer changed this review after the draft, so the app won't reply to it. Reply by hand if it needs an answer." }
        : { tone: "muted", text: "Skipped." };
    default:
      return { tone: "muted", text: "Drafting…" };
  }
}

/**
 * The reply queue on /reviews (R5): the app's drafted replies, the ones it sent, and the ones with a problem. Each card
 * shows the live review and our reply as plain text; publish.execute holders may approve, edit or skip it. Every action
 * sends the row's `attempt`: a row that moved on answers 409, shown as "This reply changed. Refresh."
 */
export function ReplyQueue({ w, b, canAct }: { w: string; b: string; canAct: boolean }) {
  const [group, setGroup] = useState<ReplyGroup>("queue");
  const fetcher = useCallback(() => replyApi.list(w, b, group), [w, b, group]);
  const { state, reload, poll } = useLoad(fetcher);
  // Quiet on focus: a failed read keeps the cards, and any edit being typed, on screen.
  useReloadOnFocus(poll, state, { failures: true });
  const { zones } = useBrandTimes(brandApi(w, b));

  let body;
  if (state.kind === "loading") body = <ListSkeleton label="Loading replies" rows={2} rowClass="h-28" />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">You can&apos;t see this business&apos;s replies.</p>;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else {
    const { replies, liveRead } = state.data;
    body = (
      <div className="flex flex-col gap-3">
        {!liveRead ? <Notice tone="warning">Google didn&apos;t answer just now, so the reviews&apos; words are missing. They show again on the next read.</Notice> : null}
        {replies.length ? (
          replies.map((r) => <ReplyRowCard key={`${r.id}:${r.attempt}`} w={w} b={b} row={r} zones={zones} canAct={canAct} onDone={reload} />)
        ) : (
          <p className="text-sm text-muted-foreground">{EMPTY[group]}</p>
        )}
      </div>
    );
  }

  return (
    <PageSection
      id="reply-queue"
      title="Replies from the app"
      description={canAct ? "Drafts wait here for a person, unless automatic replies are on in Reply settings." : "Someone with the publishing permission approves or skips these."}
    >
      <div className="flex flex-col gap-4">
        <SegmentedRadios label="Show replies" name="reply-group" value={group} onChange={setGroup} options={GROUPS} size="sm" scrollable />
        {body}
      </div>
    </PageSection>
  );
}

/** One row: the review (live), our reply, its status, and the actions the server allows from its status. */
export function ReplyRowCard({ w, b, row, zones, canAct, onDone }: { w: string; b: string; row: ReplyRow; zones: Zones; canAct: boolean; onDone(): void }) {
  const headingId = useId();
  const boxId = useId();
  const countId = useId();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(row.draft ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; changed: boolean } | null>(null);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const can = canAct ? replyActions(row) : { edit: false, approve: false, skip: false };
  const status = replyStatusLine(row, zones);
  const review = row.review;
  const bytes = replyBytes(text);
  const over = bytes > REPLY_MAX_BYTES;

  // The server's 409 says which: "This reply changed. Refresh.", "Google rejected this reply. Edit it…" or replies are off.
  const fail = (e: unknown) => {
    const text = errorMessage(e, CHANGED);
    setError({ text, changed: e instanceof ApiError && e.status === 409 && text !== REPLIES_OFF });
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };
  // Throws for ConfirmDialog, which then shows the error itself; a 409 also shows here with Refresh.
  const skip = async () => {
    try {
      await replyApi.skip(w, b, row.id, row.attempt);
    } catch (e) {
      fail(e);
      setConfirmSkip(false);
      return;
    }
    onDone();
  };

  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 id={headingId} className="text-sm font-medium">{review ? (review.author ?? "A Google user") : "A Google review"}</h3>
        <Stars rating={review?.rating ?? row.rating} />
        {review ? <span className="text-xs text-muted-foreground">{formatDate(review.createdAt, zones)}</span> : null}
      </header>
      {review ? (
        review.comment ? <p className="whitespace-pre-wrap break-words text-sm">{review.comment}</p> : <p className="text-sm text-muted-foreground">Rating only, no words.</p>
      ) : (
        <p className="text-sm text-muted-foreground">The review&apos;s words aren&apos;t shown: it isn&apos;t among Google&apos;s newest reviews, or Google didn&apos;t answer.</p>
      )}

      {editing ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={boxId} className="text-xs font-medium text-muted-foreground">Our reply, shown publicly on Google once approved</label>
          <Textarea id={boxId} value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-describedby={countId} aria-invalid={over || undefined} autoComplete="off" />
          <p id={countId} className={cn("text-xs tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>
            {bytes.toLocaleString()} of {REPLY_MAX_BYTES.toLocaleString()} bytes{over ? ": too long for Google" : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy || !replyFits(text) || text.trim() === (row.draft ?? "").trim()} onClick={() => void run(() => replyApi.edit(w, b, row.id, text.trim(), row.attempt))}>
              {busy ? "Saving…" : "Save draft"}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setEditing(false); setText(row.draft ?? ""); }}>Cancel</Button>
          </div>
          <p className="text-xs text-muted-foreground">A saved edit waits for Approve: nothing goes to Google before that.</p>
        </div>
      ) : row.draft ? (
        <div className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <p className="text-xs text-muted-foreground">{row.status === "POSTED" ? "Our reply" : "Drafted reply"}</p>
          <p className="whitespace-pre-wrap break-words">{row.draft}</p>
        </div>
      ) : null}

      <p className={cn("text-xs", status.tone === "error" ? "text-destructive" : status.tone === "warning" ? "text-warning-ink" : "text-muted-foreground")}>{status.text}</p>

      {!editing && (can.approve || can.edit || can.skip) ? (
        <div className="flex flex-wrap gap-2">
          {can.approve ? <Button size="sm" disabled={busy} onClick={() => void run(() => replyApi.approve(w, b, row.id, row.attempt))}>{busy ? "Working…" : "Approve and post"}</Button> : null}
          {can.edit ? <Button size="sm" variant="outline" disabled={busy} onClick={() => { setText(row.draft ?? ""); setEditing(true); }}>Edit</Button> : null}
          {can.skip ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmSkip(true)}>Skip</Button> : null}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-destructive">{error.text}</span>
          {error.changed ? <Button size="sm" variant="outline" onClick={onDone}>Refresh</Button> : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={confirmSkip}
        onOpenChange={setConfirmSkip}
        title="Skip this reply?"
        description="The app won't reply to this review, and the draft is deleted. You can still reply by hand."
        confirmLabel="Skip reply"
        onConfirm={skip}
        // The card is gone after a skip: focus goes to the queue's heading, not the page body.
        returnFocus={{ fallbackId: "reply-queue-h", removed: "reply-queue-h" }}
      />
    </article>
  );
}

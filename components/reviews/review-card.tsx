"use client";

import { useId, useState } from "react";
import { Star } from "lucide-react";
import { errorMessage } from "@/components/settings/api";
import { ConfirmDialog, formatDate } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { businessApi, REPLY_MAX_BYTES, REPLY_MAX_CHARS, replyBytes, type GoogleReply, type GoogleReview } from "@/lib/google-business";
import { cn } from "@/lib/utils";
import type { Zones } from "@/lib/zoned-time";

/** Google's reasons for not publishing a reply, in our words (fixed texts; Google's own is never shown). */
const REJECTED_WHY: Record<string, string> = {
  REPETITIVE: "it reads too much like other replies",
  GIBBERISH_AND_REPETITIVE: "it reads as repeated or meaningless text",
  ADVERTISING_AND_SOLICITATION: "it reads as an ad or asks for contact",
};

/** What a reply's moderation state says; null when Google shows it (or the server doesn't say). */
export function replyStateLine(reply: Pick<GoogleReply, "state" | "policyViolation">): { tone: "wait" | "rejected"; text: string } | null {
  if (reply.state === "PENDING") return { tone: "wait", text: "Waiting for Google: it checks a reply before showing it." };
  if (reply.state === "REJECTED") {
    const why = reply.policyViolation ? REJECTED_WHY[reply.policyViolation] : undefined;
    return { tone: "rejected", text: `Google didn't publish this reply${why ? `: ${why}` : ""}. Edit it and post again.` };
  }
  return null;
}

/** Whether a reply text can be posted: not empty, within Google's bytes and the server's characters. */
export const replyFits = (text: string) => text.trim().length > 0 && replyBytes(text) <= REPLY_MAX_BYTES && text.trim().length <= REPLY_MAX_CHARS;

export function Stars({ rating }: { rating: number | null }) {
  if (rating === null) return <span className="text-xs text-muted-foreground">No rating</span>;
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} aria-hidden className={cn("size-3.5", i <= rating ? "fill-warning text-warning" : "text-muted-foreground/40")} />)}
    </span>
  );
}

/**
 * One Google review, read live: who, stars, when, the words (plain text), the business's reply with Google's moderation
 * state, and for publish.execute holders a reply box. The box and its draft live only in this component's state: never
 * in localStorage or sessionStorage.
 */
export function ReviewCard({ w, b, review, zones, canReply, canDraft, highlighted = false, onReplied }: {
  w: string;
  b: string;
  review: GoogleReview;
  zones: Zones;
  canReply: boolean;
  canDraft: boolean;
  /** Opened from a link to this review (?review=). */
  highlighted?: boolean;
  onReplied(reply: GoogleReply): void;
}) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const reply = review.reply;
  const state = reply ? replyStateLine(reply) : null;
  return (
    <article
      id={`review-${review.id}`}
      aria-labelledby={headingId}
      tabIndex={highlighted ? -1 : undefined}
      className={cn("flex flex-col gap-3 rounded-xl border border-border p-4 focus-visible:outline-none", highlighted && "ring-2 ring-ring")}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 id={headingId} className="text-sm font-medium">{review.author ?? "A Google user"}</h3>
        <Stars rating={review.rating} />
        <span className="text-xs text-muted-foreground">{formatDate(review.createdAt, zones)}</span>
      </header>
      {review.comment ? <p className="whitespace-pre-wrap break-words text-sm">{review.comment}</p> : <p className="text-sm text-muted-foreground">Rating only, no words.</p>}
      {reply ? (
        <div className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <p className="text-xs text-muted-foreground">Your reply · {formatDate(reply.updatedAt, zones)}</p>
          <p className="whitespace-pre-wrap break-words">{reply.comment}</p>
          {state ? <p className={cn("text-xs", state.tone === "rejected" ? "text-destructive" : "text-muted-foreground")}>{state.text}</p> : null}
        </div>
      ) : null}
      {canReply ? (
        open ? (
          <ReplyBox w={w} b={b} review={review} canDraft={canDraft} onCancel={() => setOpen(false)} onPosted={(r) => { onReplied(r); setOpen(false); }} />
        ) : (
          <div>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{reply ? "Edit reply" : "Reply"}</Button>
          </div>
        )
      ) : null}
    </article>
  );
}

/** Writing a reply: plain text, a byte counter, an AI draft that only fills the box, and a confirm before replacing a reply on Google. */
export function ReplyBox({ w, b, review, canDraft, onCancel, onPosted }: { w: string; b: string; review: GoogleReview; canDraft: boolean; onCancel(): void; onPosted(reply: GoogleReply): void }) {
  const [text, setText] = useState(review.reply?.comment ?? "");
  const [drafting, setDrafting] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"replace" | "draft" | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const boxId = useId();
  const countId = useId();
  const bytes = replyBytes(text);
  const over = bytes > REPLY_MAX_BYTES || text.trim().length > REPLY_MAX_CHARS;

  const draft = async () => {
    setDrafting(true);
    setError(null);
    try {
      setText((await businessApi.draft(w, b, review)).draft);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDrafting(false);
    }
  };
  // Throws for ConfirmDialog, which then shows the error itself.
  const send = async () => {
    const { reply } = await businessApi.reply(w, b, review.id, text.trim());
    // 202: sent, but Google didn't confirm. The box stays with the text and says so; the server checks it later.
    if (!reply) return setUnconfirmed(true);
    onPosted(reply);
  };
  const post = async () => {
    if (review.reply) return setConfirm("replace");
    setPosting(true);
    setError(null);
    try {
      await send();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={boxId} className="text-xs font-medium text-muted-foreground">Your reply, shown publicly on Google</label>
      <Textarea id={boxId} value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-describedby={countId} aria-invalid={over || undefined} autoComplete="off" />
      <p id={countId} className={cn("text-xs tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>
        {bytes.toLocaleString()} of {REPLY_MAX_BYTES.toLocaleString()} bytes{over ? ": too long for Google" : ""} (accented letters and emoji take more than one)
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={posting || drafting || unconfirmed || !replyFits(text)} onClick={() => void post()}>{posting ? "Posting…" : "Post reply"}</Button>
        {canDraft ? (
          <Button size="sm" variant="outline" disabled={posting || drafting} onClick={() => (text.trim() ? setConfirm("draft") : void draft())}>
            {drafting ? "Drafting…" : "Draft with AI"}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" disabled={posting} onClick={onCancel}>Cancel</Button>
      </div>
      {canDraft ? <p className="text-xs text-muted-foreground">A draft only fills the box. Nothing goes to Google until you press Post reply.</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <p role="status" className={unconfirmed ? "text-sm text-muted-foreground" : "sr-only"}>
        {unconfirmed ? "Sent. Google didn't confirm yet; we'll check in a few minutes. Reload the page later to see it." : ""}
      </p>
      <ConfirmDialog
        open={confirm === "replace"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Replace your reply on Google?"
        description="The reply already shown on Google is replaced by this one."
        confirmLabel="Replace reply"
        confirmVariant="default"
        onConfirm={send}
      />
      <ConfirmDialog
        open={confirm === "draft"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Replace your text with an AI draft?"
        description="What you've written in the box is replaced."
        confirmLabel="Replace with a draft"
        confirmVariant="default"
        onConfirm={draft}
      />
    </div>
  );
}

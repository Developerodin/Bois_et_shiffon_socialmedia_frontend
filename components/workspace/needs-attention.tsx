"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, Pencil, Sparkles } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { goToSection } from "@/components/workspace/post-review/checks-section";
import type { CheckResult } from "@/shared";

/**
 * A post the Creator rewrote twice for the quality check's blockers and that is still blocked (server
 * content/rewrite-cap.ts, owner answer 4): the automatic runs leave it alone, so it says what is wrong, what to change,
 * and offers one more Rewrite (the content route's "rewrite" action: one Creator run with these findings) or the
 * person's own edit.
 */

/** The blockers to show, with their suggested fix (older checks have no fix: the note stands alone). */
export const blockingFindings = (results: readonly CheckResult[]) => results.filter((r) => r.status === "blocker");

/** Every blocker is one only a person can fix (the post's products, its pin's link): a rewrite can't help (the server refuses it). */
export const personOnly = (results: readonly CheckResult[]) => {
  const blockers = blockingFindings(results);
  return blockers.length > 0 && blockers.every((r) => r.person === true);
};

/**
 * How long "Rewriting…" waits for the new version before giving the buttons back: a Creator run takes well under a
 * minute, so one that hasn't landed by then failed or found nothing to write (the Agents feed says which).
 */
export const REWRITE_WAIT_MS = 3 * 60_000;

/**
 * oneAtATime(fn) → fn, but a call while the last one is still going returns that same promise instead of starting
 * another: a double click sends one request. (The server folds a repeat into the same run too, and refuses one for
 * an older version.)
 */
export function oneAtATime<T>(fn: () => Promise<T>): () => Promise<T> {
  let going: Promise<T> | null = null;
  return () => {
    going ??= fn().finally(() => {
      going = null;
    });
    return going;
  };
}

/**
 * The content route's "rewrite" for one version: the Creator writes a new draft, or a draft with no check gets its
 * check. `started` until `settled` changes (a new version, or the check landed); after REWRITE_WAIT_MS without that
 * the button comes back with `late`.
 * ponytail: a timer, not the run's own state; a run still queued behind others after 3 minutes reads as not finished.
 */
export function useRewrite({ base, itemId, version, settled, failed, late, onChanged }: { base: string; itemId: string; version: number; settled: string | number; failed: string; late: string; onChanged: () => void }) {
  const [pending, setPending] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setStarted(false);
    setError(null);
  }, [settled]);
  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => {
      setStarted(false);
      setError(late);
    }, REWRITE_WAIT_MS);
    return () => clearTimeout(t);
  }, [started, late]);
  // One guard per version: a double click sends one request; a new version gets a fresh one.
  const send = useMemo(
    () =>
      oneAtATime(async () => {
        setPending(true);
        setError(null);
        try {
          await request(`${base}/content/${encodeURIComponent(itemId)}`, { method: "POST", body: JSON.stringify({ action: "rewrite", version }) });
          setStarted(true);
          onChanged();
        } catch (e) {
          setError(errorMessage(e, failed));
        } finally {
          setPending(false);
        }
      }),
    [base, itemId, version, onChanged, failed],
  );
  return { pending, started, error, send };
}

/** What an approver who can't fix the draft does instead: its decision waits in the approval section. `canOverride`: rules.approve. */
export const decideText = (canOverride: boolean) => `Decide: ${canOverride ? "approve it anyway, request changes or reject it" : "request changes or reject it"}.`;
export const GoToApproval = () => <Button size="sm" onClick={() => goToSection("release-h")}>Go to approval</Button>;

export function NeedsAttention({
  base,
  itemId,
  version,
  results,
  canRewrite,
  canEdit,
  editPaused = false,
  decide = null,
  onEdit,
  onChanged,
}: {
  base: string;
  itemId: string;
  version: number;
  results: readonly CheckResult[];
  canRewrite: boolean;
  canEdit: boolean;
  /** Another editor (the drawer's alt text) is open: no Fix it yourself until it closes. */
  editPaused?: boolean;
  /** A decision on this draft waits for this person (decideText): said instead of "your role can't", with the way there. */
  decide?: string | null;
  onEdit: () => void;
  onChanged: () => void;
}) {
  // A new version (the rewrite landed, or someone edited) ends the "working" state.
  const { pending, started, error, send } = useRewrite({
    base, itemId, version, settled: version, onChanged,
    failed: "Couldn't start the rewrite. Try again.",
    late: "The rewrite didn't finish. Check the Agents feed, then try again or fix it yourself.",
  });

  const findings = blockingFindings(results);
  const rewrite = canRewrite && !personOnly(results);
  return (
    <section aria-labelledby="attention-h" className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
      <h2 id="attention-h" className="text-sm font-semibold">Needs attention</h2>
      <p className="text-sm">
        The Creator rewrote this post twice and the quality check still finds {findings.length === 1 ? "a problem" : "problems"}. It won&rsquo;t try again by itself.{" "}
        {personOnly(results) ? "Only a person can fix these: a new draft wouldn\u2019t change them." : "Read what to fix, then rewrite it once more or fix it yourself."}
      </p>
      {findings.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm">
          {findings.map((r, i) => (
            <li key={i} className="flex flex-col gap-0.5">
              <span className="font-medium">{r.check}</span>
              <span className="text-muted-foreground">{r.note}</span>
              {r.fix && <span><span className="font-medium">Suggested fix:</span> {r.fix}</span>}
            </li>
          ))}
        </ul>
      )}
      {started ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          Rewriting with these findings. This post updates by itself; follow along in the Agents feed.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {rewrite && (
            <Button size="sm" onClick={() => void send()} disabled={pending}>
              <Sparkles aria-hidden /> {pending ? "Starting…" : "Rewrite"}
            </Button>
          )}
          {canEdit && !editPaused && (
            <Button size="sm" variant={rewrite ? "outline" : "default"} onClick={onEdit}>
              <Pencil aria-hidden /> Fix it yourself
            </Button>
          )}
          {!rewrite && !canEdit && (decide ? <div className="flex flex-col items-start gap-3"><p className="text-sm">{decide}</p><GoToApproval /></div> : <p className="text-sm text-muted-foreground">Your role can&rsquo;t change this post. Someone who edits content will pick it up.</p>)}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

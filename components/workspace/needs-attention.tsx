"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, Pencil, Sparkles } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import type { CheckResult } from "@/shared";

/**
 * A post the Creator rewrote twice for the quality check's blockers and that is still blocked (server
 * content/rewrite-cap.ts, owner answer 4): the automatic runs leave it alone, so it says what is wrong, what to change,
 * and offers one more Rewrite (the content route's "rewrite" action: one Creator run with these findings) or the
 * person's own edit.
 */

/** The blockers to show, with their suggested fix (older checks have no fix: the note stands alone). */
export const blockingFindings = (results: readonly CheckResult[]) => results.filter((r) => r.status === "blocker");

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

export function NeedsAttention({
  base,
  itemId,
  version,
  results,
  canRewrite,
  canEdit,
  onEdit,
  onChanged,
}: {
  base: string;
  itemId: string;
  version: number;
  results: readonly CheckResult[];
  canRewrite: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A new version (the rewrite landed, or someone edited) ends the "working" state.
  useEffect(() => {
    setStarted(false);
    setError(null);
  }, [version]);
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
          setError(errorMessage(e, "Couldn't start the rewrite. Try again."));
        } finally {
          setPending(false);
        }
      }),
    [base, itemId, version, onChanged],
  );

  const findings = blockingFindings(results);
  return (
    <section aria-labelledby="attention-h" className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
      <h2 id="attention-h" className="text-sm font-semibold">Needs attention</h2>
      <p className="text-sm">
        The Creator rewrote this post twice and the quality check still finds {findings.length === 1 ? "a problem" : "problems"}. It won&rsquo;t try again by itself.
        Read what to fix, then rewrite it once more or fix it yourself.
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
          {canRewrite && (
            <Button size="sm" onClick={() => void send()} disabled={pending}>
              <Sparkles aria-hidden /> {pending ? "Starting…" : "Rewrite"}
            </Button>
          )}
          {canEdit && (
            <Button size="sm" variant={canRewrite ? "outline" : "default"} onClick={onEdit}>
              <Pencil aria-hidden /> Fix it yourself
            </Button>
          )}
          {!canRewrite && !canEdit && <p className="text-sm text-muted-foreground">Your role can&rsquo;t change this post. Someone who edits content will pick it up.</p>}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

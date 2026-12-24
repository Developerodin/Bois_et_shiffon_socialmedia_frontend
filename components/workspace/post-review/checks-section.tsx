"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, CircleAlert, Info, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRewrite } from "@/components/workspace/needs-attention";
import { QualityCheck } from "@/components/workspace/quality-check";
import type { ContentItem } from "@/components/workspace/content-panels";
import { approvalPill, decisionWaits, type Readiness, type ReadinessAction, type ReleaseSummary } from "@/components/workspace/post-review/review-state";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { CONNECTIONS_PAGE } from "@/lib/social-channels";


/**
 * Scrolls the drawer to a section and moves focus there (its heading, focusable with tabIndex -1), smoothly unless the
 * person asked for reduced motion. The one scroll-and-focus helper: the section strip and "Show vN" use it too.
 * `fallback`: where to go when this post has no such section (a blocker's: the approval and publishing section); null
 * to do nothing.
 */
export function goToSection(id: string, fallback: string | null = "release-h") {
  const el = document.getElementById(id) ?? (fallback ? document.getElementById(fallback) : null);
  if (!el) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
}

/** A blocker's action as a control: it goes to the control that fixes it, never re-implements it. */
function BlockerAction({ action, canEdit, canDecide, canSeeConnections, onEdit }: { action: ReadinessAction; canEdit: boolean; canDecide: boolean; canSeeConnections: boolean; onEdit: () => void }) {
  const go = (id: string, label: string) => (
    <Button size="sm" variant="outline" onClick={() => goToSection(id)}>{label}</Button>
  );
  switch (action) {
    case "connect":
      // Settings shows the Connections tab only with CONNECTIONS_READ; without it the link would land on another tab (review L9).
      return canSeeConnections
        ? <Button size="sm" variant="outline" asChild><Link href={CONNECTIONS_PAGE}>Open Connections</Link></Button>
        : <p className="text-sm text-muted-foreground">Someone who manages connections needs to connect it.</p>;
    case "addPicture":
      return canEdit ? go("preview-h", "Add picture") : null;
    case "removePicture":
      return canEdit ? go("preview-h", "Fix the pictures") : null;
    case "chooseVideo":
      return canEdit ? go("release-h", "Choose a video") : null;
    case "shorten":
      return canEdit ? <Button size="sm" variant="outline" onClick={onEdit}>Edit the text</Button> : null;
    case "approve":
      return canDecide ? go("release-h", "Go to approval") : null;
    default:
      return null;
  }
}

/**
 * The quality check of a draft a person wrote: optional, and only advice. The line always; "Run quality check" for
 * people who can edit, while it has none. The result lands in the posts list (polled), so the section updates by itself.
 */
function OptionalCheck({ base, item, canRun, onChanged }: { base: string; item: ContentItem; canRun: boolean; onChanged: () => void }) {
  const version = item.latest!.version;
  const checked = !!item.latest!.check;
  const { pending, started, error, send } = useRewrite({
    base, itemId: item.id, version, settled: `${version}:${checked}`, onChanged,
    failed: "Couldn't start the quality check. Try again.",
    late: "The quality check didn't finish. Try again in a while.",
  });
  // The result takes the button away: focus that was on it goes to the section's heading. React delivers no blur for a
  // removed element, so `onButton` still says where focus was.
  const onButton = useRef(false);
  const was = useRef(checked);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    if (checked === was.current) return;
    was.current = checked;
    setFinished(checked);
    if (checked && onButton.current) document.getElementById("checks-h")?.focus({ preventScroll: true });
    onButton.current = false;
  }, [checked]);
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-sm text-muted-foreground">Quality check is optional for posts you write</p>
      {!checked && canRun && (
        // Stays in place while it works, so focus isn't lost.
        <Button size="sm" variant="outline" onClick={() => void (started || send())} onFocus={() => { onButton.current = true; }} onBlur={() => { onButton.current = false; }} aria-disabled={pending || started} className="aria-disabled:opacity-50">
          {started && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
          {pending ? "Starting…" : started ? "Checking…" : "Run quality check"}
        </Button>
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{started && !checked ? `Checking v${version}. The result shows here by itself.` : finished ? "Check finished." : ""}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/**
 * The review's three checks, kept apart: Content quality (the quality check of the latest draft), Approval (whether an
 * approval of the latest draft holds, and whose) and Publishing readiness (the server's reasons, verbatim). A readiness
 * problem never shows as a quality failure. `release`: the post view; until it arrives only quality shows.
 * `canEdit`: this person may edit the post now (the actions that change the draft). `canApprove`: they may decide on it
 * now: "Go to approval" shows only when a decision waits there.
 */
export function ChecksSection({ base, item, release, canEdit, canApprove, canSeeConnections, onEdit, onChanged }: { base: string; item: ContentItem; release?: ReleaseSummary; canEdit: boolean; canApprove: boolean; /** Holds CONNECTIONS_READ: Settings shows this person the Connections tab. */ canSeeConnections: boolean; onEdit: () => void; /** The post changed or is being worked on: read the list again. */ onChanged: () => void }) {
  // The approval's time in the brand's zone, the viewer's beside it when it differs.
  const times = useBrandTimes(base);
  const approval = approvalPill(item.status, release);
  const current = release?.decisions.find((d) => d.current);
  const readiness: Readiness | undefined = release?.readiness;
  const optional = !!item.latest?.checkOptional;
  if (!item.latest?.check && !optional && !release) return null;
  return (
    <section aria-labelledby="checks-h" className="flex flex-col gap-4 border-t border-border pt-5">
      <h2 id="checks-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">Checks</h2>
      {/* The server checks one only while it waits for approval. */}
      {optional && <OptionalCheck key={item.id} base={base} item={item} canRun={canEdit && item.status === "AWAITING_APPROVAL"} onChanged={onChanged} />}
      {item.latest?.check && <QualityCheck check={item.latest.check} optional={optional} />}
      {approval && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Approval</h3>
          <p className="text-sm">
            {approval.text}
            {current?.by && current.at ? <span className="text-muted-foreground"> · by {current.by}, {times.fmt(current.at)}</span> : null}
          </p>
        </div>
      )}
      {readiness && item.status !== "PUBLISHED" && (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold">Publishing readiness</h3>
          {readiness.ready ? (
            <p className="flex items-center gap-2 text-sm"><Check aria-hidden className="size-4 text-success" /> Ready to publish</p>
          ) : (
            <ul aria-label="What stops it going out" className="flex flex-col gap-2 text-sm">
              {readiness.blockers.map((b) => (
                <li key={b.code + b.message} className="flex flex-wrap items-center gap-2">
                  {/* A format posted by hand, a channel switched off or an account still to choose isn't a fault: said plainly, not in red. */}
                  {b.code === "manual" || b.code === "off" || b.code === "account" ? <Info aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />}
                  <span className="min-w-0 flex-1">{b.message}</span>
                  <BlockerAction action={b.action} canEdit={canEdit} canDecide={decisionWaits(item.status, release, canApprove)} canSeeConnections={canSeeConnections} onEdit={onEdit} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

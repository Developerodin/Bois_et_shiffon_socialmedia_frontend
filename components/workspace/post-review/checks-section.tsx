"use client";

import Link from "next/link";
import { Check, CircleAlert, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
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
 * The review's three checks, kept apart: Content quality (the quality check of the latest draft), Approval (whether an
 * approval of the latest draft holds, and whose) and Publishing readiness (the server's reasons, verbatim). A readiness
 * problem never shows as a quality failure. `release`: the post view; until it arrives only quality shows.
 * `canEdit`: this person may edit the post now (the actions that change the draft). `canApprove`: they may decide on it
 * now: "Go to approval" shows only when a decision waits there.
 */
export function ChecksSection({ base, item, release, canEdit, canApprove, canSeeConnections, onEdit }: { base: string; item: ContentItem; release?: ReleaseSummary; canEdit: boolean; canApprove: boolean; /** Holds CONNECTIONS_READ: Settings shows this person the Connections tab. */ canSeeConnections: boolean; onEdit: () => void }) {
  // The approval's time in the brand's zone, the viewer's beside it when it differs.
  const times = useBrandTimes(base);
  const approval = approvalPill(item.status, release);
  const current = release?.decisions.find((d) => d.current);
  const readiness: Readiness | undefined = release?.readiness;
  if (!item.latest?.check && !release) return null;
  return (
    <section aria-labelledby="checks-h" className="flex flex-col gap-4 border-t border-border pt-5">
      <h2 id="checks-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">Checks</h2>
      {item.latest?.check && <QualityCheck check={item.latest.check} />}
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
                  {/* A format posted by hand isn't a fault: said plainly, not in red. */}
                  {b.code === "manual" ? <Info aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />}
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

"use client";

import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { ApiError } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dateText } from "@/components/workspace/post-date-field";
import { wallIn } from "@/lib/zoned-time";

/**
 * One date for a post (PR-7): the publish form starts on the post's planned date in the brand's zone, scheduling at
 * another time changes that date (the server records it and tells the approver), an approved post with a future date
 * that nobody booked says so, and an approval refused because the date changed meanwhile explains itself.
 */

/** The publish form's first time: the planned date as a wall time in `zone` when it is still ahead, else none (""). */
export function publishPrefill(scheduledFor: string | null | undefined, zone: string, now = Date.now()): string {
  if (!scheduledFor) return "";
  const at = new Date(scheduledFor);
  return Number.isNaN(at.getTime()) || at.getTime() <= now ? "" : wallIn(at, zone);
}

/** The publish form's first time, set once: `done` once the brand's zone was known; `wall` the prefill ("" = none). */
export type Prefill = { done: boolean; wall: string };
export const NO_PREFILL: Prefill = { done: false, wall: "" };

/**
 * The next prefill state for a render: unchanged once set, or while the zone isn't known yet (`zone` null; the planned
 * date can't be written as a wall time in a zone not yet read); else set from the planned date in that zone.
 */
export function nextPrefill(p: Prefill, zone: string | null, scheduledFor: string | null | undefined, now = Date.now()): Prefill {
  return p.done || zone === null ? p : { done: true, wall: publishPrefill(scheduledFor, zone, now) };
}

/**
 * The planned date and a picked time name the same minute (the form picks whole minutes; a planned date with seconds, from
 * an API client or an old row, is still "the planned date"). The server keeps the planned instant then (schedulePublication).
 */
export function sameMinute(scheduledFor: string | null | undefined, at: Date): boolean {
  if (!scheduledFor) return false;
  const planned = Date.parse(scheduledFor);
  return !Number.isNaN(planned) && Math.floor(planned / 60_000) === Math.floor(at.getTime() / 60_000);
}

/**
 * "Planned, not booked": approved with its approval holding, a planned date still ahead, and nothing booked to send it
 * (a story due to be posted by hand is planned that way on purpose, and a channel posted by hand, or switched off here, has nothing to book).
 */
export function plannedNotBooked(status: string, d: { approvalValid?: boolean; scheduledFor?: string | null; byHand?: boolean; requirements?: { provider: string | null }; readiness?: { blockers: readonly { code: string }[] }; attempts: { status: string }[] }, now = Date.now()): boolean {
  if (d.readiness?.blockers.some((b) => b.code === "off")) return false;
  if (status !== "APPROVED" || !d.approvalValid || d.byHand || d.requirements?.provider === null || !d.scheduledFor) return false;
  const at = Date.parse(d.scheduledFor);
  return at > now && !d.attempts.some((a) => a.status === "SCHEDULED");
}

export function PlannedNotBooked({ scheduledFor, zone, viewer, canPublish, broken }: { /** The network whose account needs reconnecting (accountsBroken): nothing to schedule it with until then. */ broken?: string; scheduledFor: string; /** The brand's zone; the viewer's own time shows beside it when its clock differs. */ zone: string; viewer?: string; canPublish: boolean }) {
  return (
    <p data-testid="planned-not-booked" className="flex items-start gap-2 text-sm">
      <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span>
        Planned for {dateText(scheduledFor, zone, viewer)}, not booked yet: {broken ? `the ${broken} account needs reconnecting before it can be scheduled.` : canPublish ? "schedule it below so it goes out then." : "someone who can publish needs to schedule it."}
      </span>
    </p>
  );
}

/** The publish form's note when the chosen time isn't the planned date. */
export const DATE_CHANGE_HINT = "This changes the planned date. It is recorded and the approver is told.";

/** What the server said when it refused an approval because the date changed since it was shown (approval.dateChanged). */
export type DateChanged = { seen: string | null; now: string | null; by: string | null; at: string | null };

export function dateChangedOf(e: unknown): DateChanged | null {
  if (!(e instanceof ApiError) || e.code !== "approval.dateChanged") return null;
  const d = (e.data ?? {}) as { seenScheduledFor?: string; scheduledFor?: string; changedBy?: string; changedAt?: string };
  return { seen: d.seenScheduledFor || null, now: d.scheduledFor || null, by: d.changedBy || null, at: d.changedAt || null };
}

/**
 * The refusal as a dialog: what changed, and the two ways on. Reload shows the new date to approve as usual; Override
 * (only for people with content.approveDateChange) approves now for the new date, which the server records.
 */
export function DateChangedDialog({ change, zone, viewer, canOverride, onClose, onReload, onOverride }: {
  change: DateChanged | null;
  /** The brand's zone; the viewer's own time shows beside it when its clock differs. */
  zone: string;
  viewer?: string;
  canOverride: boolean;
  onClose: () => void;
  onReload: () => Promise<void>;
  onOverride: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<"reload" | "override" | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(which: "reload" | "override") {
    setBusy(which);
    setError(null);
    try {
      await (which === "reload" ? onReload() : onOverride());
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <Dialog open={change !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent role="alertdialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>The date changed while you were reviewing</DialogTitle>
          <DialogDescription>Nothing was approved. An approval is given for the date it goes out, so check the new one first.</DialogDescription>
        </DialogHeader>
        {change && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">You saw</dt>
            <dd>{dateText(change.seen, zone, viewer)}</dd>
            <dt className="text-muted-foreground">It is now</dt>
            <dd className="font-medium">{dateText(change.now, zone, viewer)}</dd>
            {change.by && (
              <>
                <dt className="text-muted-foreground">Changed by</dt>
                <dd>{change.by}{change.at ? `, ${dateText(change.at, zone, viewer)}` : ""}</dd>
              </>
            )}
          </dl>
        )}
        <p className="text-sm text-muted-foreground">
          {canOverride ? "Reload to see the post with its new date, or approve it now for the new date." : "Reload to see the post with its new date, then approve it."}
        </p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          {canOverride && (
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void run("override")}>
              {busy === "override" ? "Approving…" : "Approve for the new date"}
            </Button>
          )}
          <Button type="button" disabled={busy !== null} onClick={() => void run("reload")}>
            {busy === "reload" ? "Reloading…" : "Reload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

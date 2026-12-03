"use client";

import { useId, useState } from "react";
import { CalendarClock, CircleAlert, LoaderCircle } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fetchShared, JOB_INTERVALS, refetchShared, useJob } from "@/components/workspace/use-job";
import { browserZone, instantOf, wallIn, zonedDayTime } from "@/lib/zoned-time";
import { postDateMode, postDateRefusal, zoneCity, type PostDateChange, type PostDateWarning } from "@/shared";

export const PAST_DATE_HINT = "This date has passed. The post won't go out by itself on a past date: schedule it, or pick a new date.";

/**
 * A date and time field in a named zone: the native datetime-local input (as the Schedule field), the zone named beside
 * it, and any warnings under it. `value` is the wall time in `zone` ("" = no date).
 */
export function DateTimeField({ id, label, value, onChange, zone, warnings = [], min, disabled }: { id?: string; label: string; value: string; onChange: (wall: string) => void; zone: string; warnings?: readonly string[]; min?: string; disabled?: boolean }) {
  const own = useId();
  const inputId = id ?? own;
  const zoneId = `${inputId}-zone`;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={inputId} className="font-medium">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id={inputId} type="datetime-local" value={value} min={min} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-describedby={zoneId} className="h-11 w-fit" />
        <span id={zoneId} className="text-muted-foreground">{zoneCity(zone)} time</span>
      </div>
      {warnings.map((w) => (
        <p key={w} role="status" className="flex items-start gap-1.5 text-xs text-warning-ink">
          <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          {w}
        </p>
      ))}
    </div>
  );
}

type DateState = { mode: "free" | "move" | "final"; refusal: string | null; timeZone: string | null; history: PostDateChange[] };
type ReleaseDate = { scheduledFor?: string | null; date?: DateState };
const pickDate = (d: ReleaseDate) => d;

/** "Tue 9 Dec, 10:00 (Paris time)", or "No date". */
export const dateText = (iso: string | null | undefined, zone: string) => (iso ? `${zonedDayTime(iso, zone)} (${zoneCity(zone)} time)` : "No date");

/**
 * The post panel's "Date and time" row: the planned date in the brand's zone (the browser's when the brand has none)
 * with Change and Clear before the post is booked, Move once it is scheduled, read-only once it is final, and the
 * reason when this person can't change it. It reads the post view the release panel polls (same URL, no extra polling)
 * and saves through the one set-date action; the answer refreshes that view, the post list and every calendar month read.
 */
export function PostDateRow({ base, id, status, scheduledFor, perms, onChanged, onDone }: { base: string; id: string; status: string; scheduledFor: string | null; perms: readonly string[]; onChanged: () => void; onDone?: () => void }) {
  // `onDone`: the row is the body of the Add date dialog (AddDateButton): it opens on the form and closes the dialog when saved or cancelled.
  const inDialog = onDone !== undefined;
  const url = `${base}/content/${encodeURIComponent(id)}`;
  const { data } = useJob(url, { pick: pickDate as (d: never) => ReleaseDate, intervals: JOB_INTERVALS.publishing, off: true });
  const zone = data?.date?.timeZone || browserZone();
  // The row's own status and date follow the list (the parent's), the server's rules follow the post view.
  const mode = data?.date?.mode ?? postDateMode(status);
  const refusal = data?.date ? data.date.refusal : postDateRefusal(status, new Set(perms));
  const current = data?.scheduledFor !== undefined ? data.scheduledFor : scheduledFor;
  const [editing, setEditing] = useState(inDialog);
  const [wall, setWall] = useState("");
  const [requestId, setRequestId] = useState(() => (inDialog ? crypto.randomUUID() : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<PostDateWarning[]>([]);
  const reasonId = useId();

  const open = () => {
    setWall(current ? wallIn(new Date(current), zone) : "");
    setRequestId(crypto.randomUUID());
    setError(null);
    setWarnings([]);
    setEditing(true);
  };
  // `id`: the request's idempotency key: one per edit session (a retry of the same save replays it), a fresh one per Clear.
  async function save(to: string | null, id: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await request<ReleaseDate & { dateChange?: { warnings: PostDateWarning[] } }>(url, {
        method: "POST",
        body: JSON.stringify({ action: "set-date", from: current ?? null, scheduledFor: to, requestId: id, timeZone: browserZone() }),
      });
      // A fresh read, not this reply: the post's GET also carries boards and story frames that set-date doesn't return.
      await fetchShared(url, true).catch(() => undefined);
      setWarnings(res.dateChange?.warnings ?? []);
      setEditing(false);
      onChanged();
      onDone?.();
      // Every calendar month read (?from=…): the post moves day there too.
      refetchShared(`${base}/content?`);
    } catch (e) {
      setError(errorMessage(e));
      // A stale view (someone else changed it): show the date as it is now.
      void fetchShared(url, true).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  const picked = wall ? instantOf(wall, zone) : null;
  const past = picked !== null && picked.getTime() < Date.now();
  const problem = !wall ? (mode === "move" ? "Pick a date and time." : null) : !picked ? "That time doesn't exist in this zone (the clocks change). Pick another." : mode === "move" && past ? "Pick a time from now on" : null;
  const history = data?.date?.history ?? [];

  return (
    <section aria-label="Date and time" className={inDialog ? "" : "rounded-xl border bg-card px-4 py-3"}>
      {!inDialog && <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <CalendarClock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="font-medium">Date and time</span>
          <span data-testid="post-date-value" className={current ? "text-foreground" : "text-muted-foreground"}>{dateText(current, zone)}</span>
        </p>
        {!editing && mode !== "final" && (
          <div className="flex gap-1.5">
            <Button type="button" variant="outline" size="sm" disabled={!!refusal} aria-describedby={refusal ? reasonId : undefined} onClick={open}>
              {mode === "move" ? "Move" : current ? "Change" : "Set date"}
            </Button>
            {mode === "free" && current && (
              <Button type="button" variant="ghost" size="sm" disabled={!!refusal || busy} aria-describedby={refusal ? reasonId : undefined} onClick={() => void save(null, crypto.randomUUID())}>
                Clear
              </Button>
            )}
          </div>
        )}
      </div>}
      {refusal && <p id={reasonId} className="mt-1 text-xs text-muted-foreground">{refusal}</p>}
      {editing && (
        <form
          className={inDialog ? "flex flex-col gap-3" : "mt-3 flex flex-col gap-3"}
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem && picked) void save(picked.toISOString(), requestId);
          }}
        >
          <DateTimeField label={mode === "move" ? "New date and time" : "Date and time"} value={wall} onChange={setWall} zone={zone} warnings={mode === "free" && past ? [PAST_DATE_HINT] : []} />
          {mode === "move" && <p className="text-xs text-muted-foreground">The booking moves as one: it stays at its current time until the new one is confirmed. The approval stays valid.</p>}
          {problem && wall && <p className="text-xs text-destructive">{problem}</p>}
          <div className="flex gap-1.5">
            <Button type="submit" size="sm" disabled={busy || !!problem || !picked}>
              {busy && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
              {mode === "move" ? "Move" : "Save"}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => (inDialog ? onDone() : setEditing(false))}>Cancel</Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {!editing && warnings.map((w) => (
        <p key={w.code} role="status" className="mt-2 flex items-start gap-1.5 text-xs text-warning-ink">
          <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          {w.message}
        </p>
      ))}
      {!inDialog && history.length > 0 && (
        <details className="mt-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Date changes ({history.length})</summary>
          <ol className="mt-1 flex flex-col gap-0.5">
            {history.map((h) => (
              <li key={`${h.at}${h.op}`}>
                {h.by} {h.op === "move" ? "moved it" : h.op === "clear" ? "cleared the date" : "set the date"}
                {h.op !== "clear" ? ` from ${h.from ? zonedDayTime(h.from, h.timeZone) : "no date"} to ${zonedDayTime(h.to!, h.timeZone)}` : ` (was ${h.from ? zonedDayTime(h.from, h.timeZone) : "none"})`} ({zoneCity(h.timeZone)} time) · {zonedDayTime(h.at, zone)}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

/**
 * The approver's line: "You're approving v2 to go out Tue 9 Dec, 10:00 (Paris time) on Instagram @account", or "with no
 * date yet" when undated. Older servers send no channel: the line then names the date only.
 */
export function approvalSummary(version: number, d: { scheduledFor?: string | null; date?: { timeZone: string | null }; goesOut?: { channel: string; account: string | null } }): string {
  const zone = d.date?.timeZone || browserZone();
  const when = d.scheduledFor ? `to go out ${dateText(d.scheduledFor, zone)}` : "with no date yet";
  const where = d.goesOut ? ` on ${d.goesOut.channel}${d.goesOut.account ? ` ${d.goesOut.account}` : ""}` : "";
  return `You're approving v${version} ${when}${where}.`;
}

/**
 * "Add date" for a post with none (the panel's header, opened from the calendar's No date strip): a small dialog with the
 * same date form and the same set-date action as the Date and time row. Shown only when this person can set the date now.
 */
export function AddDateButton({ base, id, title, status, perms, onChanged }: { base: string; id: string; title: string; status: string; perms: readonly string[]; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  if (postDateMode(status) !== "free" || postDateRefusal(status, new Set(perms))) return null;
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2 text-xs pointer-coarse:h-11" onClick={() => setOpen(true)}>
        <CalendarClock aria-hidden className="size-3.5" />
        Add date
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a date</DialogTitle>
            <DialogDescription>When &ldquo;{title}&rdquo; should go out. It appears on that day in the calendar; approval isn&rsquo;t needed again.</DialogDescription>
          </DialogHeader>
          {open && <PostDateRow base={base} id={id} status={status} scheduledFor={null} perms={perms} onChanged={onChanged} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

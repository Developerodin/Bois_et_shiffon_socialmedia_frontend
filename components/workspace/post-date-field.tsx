"use client";

import { useEffect, useId, useReducer, useRef, useState, type ReactElement, type ReactNode } from "react";
import { CalendarClock, CircleAlert, LoaderCircle, Trash2 } from "lucide-react";
import { getUnsaved, guardedNavigate, useUnsavedGuard } from "@/components/context/unsaved";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { dismissToast, toast } from "@/components/ui/toast";
import { DatePassed } from "@/components/workspace/date-passed";
import { accountsBroken, accountWord, copyNote, namesAccount, type CopyFor } from "@/components/workspace/release";
import { PROVIDER_NAME } from "@/lib/social-channels";
import { fetchShared, JOB_INTERVALS, refetchShared, useJob } from "@/components/workspace/use-job";
import { READ_ONCE, STOP_GONE, useBrandZone } from "@/components/shell/brand-zone";
import { newPostTime } from "@/lib/calendar-month";
import { TIME_INPUT_PROPS, typedTime } from "@/lib/time-input";
import { cn } from "@/lib/utils";
import { bothTimes, browserZone, canonicalZone, checkWall, MAX_YEAR, MIN_YEAR, savedText, usableZone, wallIn, wallText, yourTime, yourTimeHint, zoneLabel, zonedDayTime } from "@/lib/zoned-time";
import { postDateMode, postDateRefusal, zoneCity, type PostDateChange, type PostDateWarning } from "@/shared";

const PASSED = "That time has passed. Pick a time from now on.";
const PASSED_DAY = "That day has passed. Pick a day from today on.";
export const PAST_DATE_HINT = "This date has passed. The post won't go out by itself on a past date: schedule it, or pick a new date.";

/** The time a date gets when none is set yet. */
export const DEFAULT_TIME = "10:00";

/** The wall time with its date part set to `date` ("" clears it), keeping the time it has, else `time` (else 10:00). */
export const withDate = (value: string, date: string, time = "") => (date ? `${date}T${value.slice(11) || time || DEFAULT_TIME}` : "");
/** The unsaved date of a form in a dialog, which only asks about that when it closes. */
const IN_DIALOG = "the date";

/** The wall time with its time part set to `time`; unchanged while there is no date or the time is empty. */
export const withTime = (value: string, time: string) => (value && time ? `${value.slice(0, 10)}T${time}` : value);

/** Why a wall time in `zone` can't be used as typed, or null: a date that isn't one, or a time the clocks skip. */
export function wallProblem(wall: string, zone: string): string | null {
  const c = checkWall(wall, zone);
  return c.ok ? null : c.reason === "invalid" ? "Enter a valid date." : "That time doesn't exist in this zone (the clocks change). Pick another.";
}

/**
 * A date and a time in a named zone: a native date input (years MIN_YEAR..MAX_YEAR, so a 6-digit year can't be typed) and a
 * separate time input, the date read back in words when it is valid, and the zone with its offset. `value` is the wall time
 * in `zone` ("YYYY-MM-DDTHH:mm", "" = no date); changing the date keeps the time and changing the time keeps the date.
 * A time picked before any date is held here and used when a date is picked. `min`: a wall time, its date bounds the date.
 * `startTime`: the time such a date gets instead of 10:00. `error`: why the value can't be used, said under the inputs and tied to them.
 * Under a valid time, what it is on the viewer's own clock when that reads differently ("= 14:30 your time").
 */
export function DateTimeField({ id, label, value, onChange, zone, viewer, warnings = [], min, startTime, error, disabled }: { id?: string; label: string; value: string; onChange: (wall: string) => void; zone: string; /** The viewer's zone, for the "your time" hint; their browser's when not given. */ viewer?: string; warnings?: readonly string[]; min?: string; startTime?: string; error?: string | null; disabled?: boolean }) {
  const own = useId();
  const dateId = id ?? own;
  const timeId = `${dateId}-time`;
  const zoneId = `${dateId}-zone`;
  const errorId = `${dateId}-error`;
  const [pending, setPending] = useState<string | null>(null);
  // The time as typed while it isn't a whole one yet ("14:" on the way to "14:30"); null shows the field's time.
  const [typed, setTyped] = useState<string | null>(null);
  // Left as something that isn't a time: only then is it called wrong, not halfway through typing.
  const [wrong, setWrong] = useState(false);
  const date = value.slice(0, 10);
  const time = value ? value.slice(11) : pending ?? startTime ?? DEFAULT_TIME;
  const valid = value ? checkWall(value, zone) : null;
  // "= 14:30 your time" when the viewer's own clock reads differently (owner, 2026-12-04).
  const hint = valid?.ok ? yourTimeHint(valid.at.toISOString(), { brand: zone, viewer: viewer ?? browserZone() }) : null;
  const minDate = min && min.slice(0, 10) > `${MIN_YEAR}-01-01` ? min.slice(0, 10) : `${MIN_YEAR}-01-01`;
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5 text-sm" aria-describedby={zoneId}>
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={dateId} className="text-xs text-muted-foreground">Date</label>
          <Input
            id={dateId}
            type="date"
            value={date}
            min={minDate}
            max={`${MAX_YEAR}-12-31`}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => {
              // Partly typed, the input reports "": the time is kept for when the date is whole again.
              if (!e.target.value && value) setPending(time);
              // An unfinished time goes along as typed: never saved as another one than the field shows.
              onChange(typed !== null && !typedTime(typed) && e.target.value ? `${e.target.value}T${typed}` : withDate(value, e.target.value, time));
            }}
            className="h-11 w-fit"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={timeId} className="text-xs text-muted-foreground">Time (24-hour)</label>
          <Input
            id={timeId}
            {...TIME_INPUT_PROPS}
            value={typed ?? time}
            disabled={disabled}
            aria-invalid={wrong || !!error}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => {
              const t = typedTime(e.target.value);
              // Whole, with or without its colon: shown as HH:mm at once ("2355" turns into 23:55).
              setTyped(t && /^(\d{4}|.{5})$/.test(e.target.value) ? null : e.target.value);
              setWrong(false);
              // Not a time: passed on as typed, so the wall time is invalid and Save/Create stay off (never the last good time).
              if (!t) return value && onChange(`${value.slice(0, 10)}T${e.target.value}`);
              setPending(t);
              onChange(withTime(value, t));
            }}
            onBlur={() => (typed !== null && typedTime(typed) ? setTyped(null) : setWrong(typed !== null))}
            className="h-11 w-24"
          />
        </div>
      </div>
      {wrong && <p className="text-xs text-destructive">Enter the time as HH:mm, 24-hour (14:30).</p>}
      {error && <p id={errorId} role="alert" className="text-xs text-destructive">{error}</p>}
      <p id={zoneId} className="font-medium">Time zone: {zoneLabel(zone, valid?.ok ? valid.at : new Date())}</p>
      {valid?.ok && (
        <p data-testid="date-confirm" aria-live="polite" className="text-muted-foreground">
          {wallText(value)}
          {hint ? <span className="block text-xs">{hint}</span> : null}
        </p>
      )}
      {warnings.map((w) => (
        <p key={w} role="status" className="flex items-start gap-1.5 text-xs text-warning-ink">
          <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          {w}
        </p>
      ))}
    </fieldset>
  );
}

const FROM_NOW = "Pick a time from now on";
/** Why the row's form can't save `wall` (in `zone`), or null. Free: empty is "no change" (Save stays off). Move: a time from now on. */
export function rowDateProblem(wall: string, zone: string, mode: "free" | "move" | "final", now = Date.now()): string | null {
  if (!wall) return mode === "move" ? "Pick a date and time." : null;
  const c = checkWall(wall, zone);
  if (!c.ok) return wallProblem(wall, zone);
  return mode === "move" && c.at.getTime() < now ? FROM_NOW : null;
}

type DateState = { mode: "free" | "move" | "final"; refusal: string | null; timeZone: string | null; history: PostDateChange[] };
type ReleaseDate = { scheduledFor?: string | null; byHand?: boolean; date?: DateState };
const pickDate = (d: ReleaseDate) => d;
// Read once when no panel has yet (READ_ONCE; the release panel polls the same URL): the row needs the brand's zone
// before it edits. A post that is gone or hidden stops (STOP_GONE).

/** A zone a date change was made in, as this browser can format it (UTC when it can't: an old browser, a dropped name). */
const hz = (zone: string) => usableZone(zone) ?? "UTC";

/**
 * "Tue 9 Dec, 10:00 Paris time", and the viewer's own time when `viewer` is given and its clock differs ("Tue 9 Dec,
 * 10:00 Paris time (04:00 your time)": the same "(… your time)" as bothTimes), or "No date".
 */
export function dateText(iso: string | null | undefined, zone: string, viewer?: string) {
  if (!iso) return "No date";
  if (!storedDateOk(iso)) return "Unreadable date";
  const yours = viewer ? yourTime(iso, { brand: zone, viewer }) : null;
  return `${zonedDayTime(iso, zone)} ${zoneCity(canonicalZone(zone))} time${yours ? ` (${yours})` : ""}`;
}
/** A stored date that is a real instant (a bad one shows as an error, never as a made-up date). */
const storedDateOk = (iso: string) => !Number.isNaN(Date.parse(iso));

/**
 * The post panel's "Date and time" row: the planned date in the brand's zone (UTC when the brand has none), the viewer's
 * own time beside it
 * with Change and Clear before the post is booked, Move once it is scheduled, read-only once it is final, and the
 * reason when this person can't change it. It reads the post view the release panel polls (same URL, no extra polling)
 * and saves through the one set-date action; the answer refreshes that view, the post list and every calendar month read.
 */
export function PostDateRow({ base, id, status, scheduledFor, perms, onChanged, onDone, day, askNext = false }: { /** In a dialog, for a post that was missed: its form asks for the next date, from now on, and keeps the post's time. */ askNext?: boolean; /** In a dialog: the calendar day its form starts on, instead of the date the post has. */ day?: string; base: string; id: string; status: string; scheduledFor: string | null; perms: readonly string[]; onChanged: () => void; onDone?: (saved?: string, warnings?: readonly PostDateWarning[]) => void }) {
  // `onDone`: the row is the body of a date dialog (AddDateButton, ChangeDateButton): it opens on the form, filled with the
  // post's date, and closes the dialog when saved (with what was saved, in words) or cancelled.
  const inDialog = onDone !== undefined;
  const url = `${base}/content/${encodeURIComponent(id)}`;
  const { data, failed, reload } = useJob(url, { pick: pickDate as (d: never) => ReleaseDate, intervals: JOB_INTERVALS.publishing, done: READ_ONCE, stopOn: STOP_GONE });
  // The zone the server judges the date in: the post view's (the brand's, UTC when unset), else (an older server's null)
  // the brand's from useBrandZone. Until one is known a time typed or saved would be read in the wrong zone, so
  // Change, Set date, Move and Save wait for it.
  const bz = useBrandZone(base);
  // A zone this browser can't format (usableZone) leaves the date read-only: typed in any other zone it would be wrong.
  const sentZone = data?.date?.timeZone ?? null;
  const viewZone = sentZone ? usableZone(sentZone) : null;
  const zoneFailed = !sentZone && bz.failed;
  const zone = viewZone ?? bz.zone ?? "UTC";
  const zoneKnown = data !== null && (sentZone ? !!viewZone : bz.zone !== undefined && !bz.failed);
  // The row's own status and date follow the list (the parent's), the server's rules follow the post view.
  const mode = data?.date?.mode ?? postDateMode(status);
  const refusal = data?.date ? data.date.refusal : postDateRefusal(status, new Set(perms));
  const current = data?.scheduledFor !== undefined ? data.scheduledFor : scheduledFor;
  const [editing, setEditing] = useState(inDialog);
  const [wall, setWall] = useState("");
  // The wall time the form opened on: only a change from it is unsaved work (an untouched form never asks before closing).
  const [initial, setInitial] = useState("");
  // What the last save did, said briefly under the row ("Saved · Thu, 3 Dec 2026 · 14:30 IST").
  const [saved, setSaved] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(() => (inDialog ? crypto.randomUUID() : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<PostDateWarning[]>([]);
  const reasonId = useId();
  // In a dialog the form is there before the zone is: the post's date goes in once, when it can be read in that zone.
  const [filled, setFilled] = useState(!inDialog);
  if (!filled && zoneKnown) {
    setFilled(true);
    // `askNext`: no date is suggested; the post's time waits in the field (startTime).
    const onDay = day ? newPostTime(day, new Date(), zone) : null;
    if (!askNext && (onDay || (current && storedDateOk(current)))) {
      const start = onDay ?? wallIn(new Date(current!), zone);
      setWall(start);
      setInitial(start);
    }
  }
  useUnsavedGuard(editing && wall !== initial, inDialog ? { bar: false, label: IN_DIALOG } : undefined);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 6000);
    return () => clearTimeout(t);
  }, [saved]);

  const open = () => {
    const start = current && storedDateOk(current) ? wallIn(new Date(current), zone) : "";
    setWall(start);
    setInitial(start);
    setSaved(null);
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
        // timeZone: the brand's effective zone, for an older server that otherwise falls back to the one sent.
        body: JSON.stringify({ action: "set-date", from: current ?? null, scheduledFor: to, requestId: id, timeZone: zone }),
      });
      // A fresh read, not this reply: the post's GET also carries boards and story frames that set-date doesn't return.
      await fetchShared(url, true).catch(() => undefined);
      setWarnings(res.dateChange?.warnings ?? []);
      const yours = to ? yourTime(to, { brand: zone, viewer: bz.viewer }) : null;
      const said = to ? `Saved · ${savedText(to, zone)}${yours ? ` (${yours})` : ""}` : "Date cleared";
      setSaved(said);
      setEditing(false);
      onChanged();
      onDone?.(said, res.dateChange?.warnings);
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

  const check = wall ? checkWall(wall, zone) : null;
  const picked = check?.ok ? check.at : null;
  const past = picked !== null && picked.getTime() < Date.now();
  const rule = askNext ? "move" : mode;
  const problem = rowDateProblem(wall, zone, rule);
  const passedText = (to: string) => (to.slice(0, 10) < wallIn(new Date(), zone).slice(0, 10) ? PASSED_DAY : PASSED);
  const passed = askNext && problem === FROM_NOW ? passedText(wall) : null;
  const had = askNext && zoneKnown && current && storedDateOk(current) ? current : null;
  // The popup beside the message under the field: once for a date and time, when the date is picked or the field is left, not while typing.
  const told = useRef("");
  const popup = useRef<number | null>(null);
  const typing = useRef(false);
  // Until the post and the zone are read, a date can't be judged and the post's own time isn't known: no typing yet.
  const waiting = askNext && !zoneKnown;
  const form = useRef<HTMLFormElement>(null);
  const waited = useRef(waiting);
  useEffect(() => {
    if (waiting || !waited.current) return;
    waited.current = false;
    // The window opened with only Cancel to focus: on to the date, unless the person went to Close.
    const at = document.activeElement;
    // After a retried read, the Retry that had the focus is gone and the window itself has it.
    if (!at || at === document.body || at === form.current?.closest("[role=dialog]") || form.current?.contains(at)) form.current?.querySelector("input")?.focus();
  }, [waiting]);
  // The last press was outside the window: the field is left to close it, or for the popup itself.
  const outside = useRef(false);
  useEffect(() => {
    if (!askNext) return;
    const press = (e: PointerEvent) => void (outside.current = !form.current?.closest("[role=dialog]")?.contains(e.target as Node));
    document.addEventListener("pointerdown", press, true);
    return () => document.removeEventListener("pointerdown", press, true);
  }, [askNext]);
  const tell = (to: string) => {
    if (!askNext || to === told.current || rowDateProblem(to, zone, rule) !== FROM_NOW) return;
    told.current = to;
    if (popup.current !== null) dismissToast(popup.current);
    popup.current = toast({ tone: "warning", title: passedText(to) });
  };
  const [, checkAgain] = useReducer((n: number) => n + 1, 0);
  const unreadable = !!current && !storedDateOk(current);
  const history = data?.date?.history ?? [];

  return (
    <section aria-label="Date and time" className={inDialog ? "" : "rounded-xl border bg-card px-4 py-3"}>
      {!inDialog && <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <CalendarClock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="font-medium">Date and time</span>
          <span data-testid="post-date-value" className={unreadable ? "text-destructive" : current ? "text-foreground" : "text-muted-foreground"}>{dateText(current, zone, bz.viewer)}<DatePassed post={{ status, scheduledFor: current, byHand: data?.byHand }} /></span>
        </p>
        {!editing && mode !== "final" && (
          <div className="flex gap-1.5">
            <Button type="button" variant="outline" size="sm" disabled={!!refusal || !zoneKnown} aria-describedby={refusal ? reasonId : undefined} onClick={open}>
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
      {(zoneFailed || (failed && data === null)) && (
        <p role="alert" className={cn("mt-1 flex flex-wrap items-center gap-2 text-xs text-destructive", inDialog && "mb-3")}>
          {zoneFailed ? "Couldn't read the business's time zone, so the date can't be changed yet." : "Couldn't read this post's date rules, so the date can't be changed yet."}
          <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => (zoneFailed ? bz.retry() : void reload())}>Retry</Button>
        </p>
      )}
      {editing && (
        <form
          ref={form}
          className={inDialog ? "flex flex-col gap-3" : "mt-3 flex flex-col gap-3"}
          onSubmit={(e) => {
            e.preventDefault();
            // The time may have passed since it was picked.
            if (askNext && rowDateProblem(wall, zone, rule)) {
              tell(wall);
              return checkAgain();
            }
            if (!problem && picked && zoneKnown) void save(picked.toISOString(), requestId);
          }}
        >
          {waiting && !zoneFailed && !failed && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />Loading the post&rsquo;s date…</p>}
          {had && Date.parse(had) < Date.now() && <p className="text-sm">Its date, {dateText(had, zone, bz.viewer)}, has passed. Pick the next date.</p>}
          <div
            onKeyDown={() => {
              typing.current = true;
              outside.current = false;
            }}
            onPointerDown={() => (typing.current = false)}
            // Not on the way to Cancel or Close, nor by a press outside.
            onBlur={(e) => !outside.current && !e.relatedTarget?.closest("button") && tell(wall)}
          >
            <DateTimeField
              label="New date (not saved yet)" value={wall} zone={zone} viewer={bz.viewer} warnings={!askNext && mode === "free" && past ? [PAST_DATE_HINT] : []}
              min={askNext && zoneKnown ? wallIn(new Date(), zone) : undefined} startTime={waiting ? "" : had ? wallIn(new Date(had), zone).slice(11) : undefined} error={passed} disabled={waiting}
              onChange={(to) => {
                setWall(to);
                if (!typing.current) tell(to);
              }}
            />
          </div>
          {mode === "move" && <p className="text-xs text-muted-foreground">The booking moves as one: it stays at its current time until the new one is confirmed. The approval stays valid.</p>}
          {problem && wall && !passed && <p className="text-xs text-destructive">{problem}</p>}
          <div className="flex gap-1.5">
            <Button type="submit" size="sm" disabled={busy || !!problem || !picked || !zoneKnown}>
              {busy && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
              {mode === "move" ? "Move" : "Save"}
            </Button>
            {mode === "free" && current && !askNext && (
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void save(null, crypto.randomUUID())}>Clear date</Button>
            )}
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => (onDone ? onDone() : setEditing(false))}>Cancel</Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <p role="status" data-testid="post-date-saved" className="mt-2 text-xs font-medium text-success-ink empty:hidden">{!editing && saved}</p>
      {!editing && <WarningLines className="mt-2" warnings={warnings} />}
      {!inDialog && history.length > 0 && (
        <details className="mt-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Date changes ({history.length})</summary>
          <ol className="mt-1 flex flex-col gap-0.5">
            {history.map((h) => (
              <li key={`${h.at}${h.op}`}>
                {h.by} {h.op === "move" ? "moved it" : h.op === "clear" ? "cleared the date" : "set the date"}
                {h.op !== "clear" ? ` from ${h.from ? zonedDayTime(h.from, hz(h.timeZone)) : "no date"} to ${zonedDayTime(h.to!, hz(h.timeZone))}` : ` (was ${h.from ? zonedDayTime(h.from, hz(h.timeZone)) : "none"})`} ({usableZone(h.timeZone) ? `${zoneCity(canonicalZone(h.timeZone))} time` : "UTC"}) · {bothTimes(h.at, { brand: zone, viewer: bz.viewer }, "full")}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

/** What the server warned about with an answer it gave (a date set, a post booked). */
export function WarningLines({ warnings, className }: { warnings: readonly PostDateWarning[]; className?: string }) {
  return warnings.map((w) => (
    <p key={w.code} role="status" className={cn("flex items-start gap-1.5 text-xs text-warning-ink", className)}>
      <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
      {w.message}
    </p>
  ));
}

/**
 * The approver's line: "You're approving v2 to go out Tue 9 Dec, 10:00 (Paris time) on Instagram @account" (with the
 * viewer's own time when `viewer` is given and differs), or "with no date yet" when undated. Older servers send no channel: the line then names the date only.
 * A copy nothing publishes on its own (copyNote) says so instead of a date and place.
 * `booked` false: an approval that books nothing (a blocked draft approved anyway), so no date is promised.
 */
export function approvalSummary(version: number, d: { scheduledFor?: string | null; date?: { timeZone?: string | null }; goesOut?: { channel: string; account: string | null }; copyFor?: CopyFor; requirements?: { provider: string | null }; readiness?: { blockers: readonly { code: string; message?: string }[] } }, viewer?: string, booked = true): string {
  const held = copyNote(d.copyFor);
  if (held) return `You're approving v${version}. ${held}`;
  // The channel is switched off here: no date or place is promised.
  const off = d.readiness?.blockers.find((b) => b.code === "off")?.message;
  if (off) return `You're approving v${version}. ${off}`;
  // UTC when the brand has none, as the server judges it (or when this browser can't format its zone).
  const zone = (d.date?.timeZone && usableZone(d.date.timeZone)) || "UTC";
  const when = d.scheduledFor ? `to go out ${dateText(d.scheduledFor, zone, viewer)}` : "with no date yet";
  const where = d.goesOut ? ` on ${d.goesOut.channel}${d.goesOut.account ? ` ${d.goesOut.account}` : ""}` : "";
  if (!booked) return `You're approving v${version}${where && ` to go out${where}`}.`;
  // Auto-publish never picks a LinkedIn Page or X account: a post that names none waits for a person.
  const choose = namesAccount(d.requirements?.provider) && d.goesOut && !d.goesOut.account ? accountsBroken(d) ? ` The ${PROVIDER_NAME[d.requirements.provider]} account needs reconnecting before it can be scheduled.` : ` Someone still has to choose the ${accountWord(d.requirements.provider)} and schedule it.` : "";
  return `You're approving v${version} ${when}${where}.${choose}`;
}

/**
 * The dialog around the date form, with the button that opens it (and gets focus back); closing it with a typed date asks
 * first; other unsaved work (a note in the panel behind it) isn't lost by closing, so it isn't asked about. `ask` false: it just closes, where a draft is open behind the dialog (the full-page editor): the question would
 * name that draft too, as if closing threw it away.
 */
function DateDialog({ open, onOpenChange, trigger, title, description, ask = true, children }: { open: boolean; onOpenChange: (o: boolean) => void; trigger: ReactNode; title: string; description: ReactNode; ask?: boolean; children: ReactNode }) {
  const last = useRef<HTMLElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => (o || !ask || !getUnsaved().entries.some((e) => e.label === IN_DIALOG) ? onOpenChange(o) : guardedNavigate(() => onOpenChange(false)))}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        className="sm:max-w-md"
        onBlur={(e) => (last.current = e.target)}
        onInteractOutside={(e) => {
          // A popup over the window (toast) isn't a press outside it: the window stays, and so does the focus.
          if (!(e.target as Element).closest("[data-toast]")) return;
          e.preventDefault();
          setTimeout(() => (!document.activeElement || document.activeElement === document.body) && last.current?.focus(), 50);
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {open && children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Add date" for a post with none (the panel's header, opened from the calendar's No date strip): a small dialog with the
 * same date form and the same set-date action as the Date and time row. Shown only when this person can set the date now.
 */
export function AddDateButton({ base, id, title, status, perms, onChanged, className }: { base: string; id: string; title: string; status: string; perms: readonly string[]; onChanged: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  if (postDateMode(status) !== "free" || postDateRefusal(status, new Set(perms))) return null;
  return (
    <DateDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button type="button" variant="outline" size="sm" className={cn("h-7 gap-1.5 px-2 text-xs pointer-coarse:h-11", className)}>
            <CalendarClock aria-hidden className="size-3.5" />
            Add date
          </Button>
        }
        title="Add a date"
        description={<>When &ldquo;{title}&rdquo; should go out. It appears on that day in the calendar; approval isn&rsquo;t needed again.</>}
      >
        <PostDateRow base={base} id={id} status={status} scheduledFor={null} perms={perms} onChanged={onChanged}
          onDone={(saved) => {
            setOpen(false);
            // This button goes once the post has a date: focus goes to the panel's title, after the dialog gave it back here.
            if (saved) setTimeout(() => document.querySelector<HTMLElement>("[data-peek-title]")?.focus({ preventScroll: true }), 60);
          }}
        />
    </DateDialog>
  );
}

/**
 * A post's date on a row in the agents' panels, as a control: the date in words (`text`) and "Change date" ("Set date"
 * without one), which opens the same date form and set-date action as the opened post. Plain text when the post is out,
 * when this person can't change the date, and with the flag `scout-ideas` off.
 * `inEditor`: on the full-page editor, its own button instead (whatever the flag) and a line in the dialog on what saving
 * the date does to the draft being written, which the dialog leaves alone.
 * `trigger`: a button of the caller's own instead (whatever the flag). `day`: the calendar day the form starts on.
 * `askNext`: the post was missed: no date is filled in, and only one from now on can be saved.
 * `onOpenChange`: hears the dialog open and close, for a list that must keep the row meanwhile.
 */
export function ChangeDateButton({ base, item, perms, text, onSaved, inEditor, trigger, day, askNext, onOpenChange }: { trigger?: ReactElement; day?: string; askNext?: boolean; onOpenChange?: (open: boolean) => void; inEditor?: { trigger: ReactElement; note: string }; base: string; item: { id: string; title: string; status: string; scheduledFor: string | null }; perms: readonly string[]; text: string; /** After a save, beside the posts list's own read. */ onSaved?: () => void }) {
  const on = useFeatureOn("scout-ideas");
  const [open, show] = useState(false);
  const setOpen = (o: boolean) => {
    show(o);
    onOpenChange?.(o);
  };
  if ((!on && !inEditor && !trigger) || postDateRefusal(item.status, new Set(perms))) return <span>{text}</span>;
  const verb = item.scheduledFor ? "Change date" : "Set date";
  return (
    <DateDialog
        open={open}
        onOpenChange={setOpen}
        ask={!inEditor}
        trigger={inEditor?.trigger ?? trigger ?? (
          <button type="button" aria-label={`${text} ${verb}: ${item.title}`} className="inline-flex min-h-6 max-w-full flex-wrap items-center gap-x-1.5 rounded-sm text-left text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
            <span>{text}</span>
            <span className="font-medium text-primary-strong underline-offset-2 hover:underline">{verb}</span>
          </button>
        )}
        title={verb === "Set date" ? "Set a date" : "Change the date"}
        description={<>When &ldquo;{item.title}&rdquo; should go out. It moves to that day on the calendar.{inEditor && ` ${inEditor.note}`}</>}
      >
        <PostDateRow
          base={base}
          id={item.id}
          status={item.status}
          scheduledFor={item.scheduledFor}
          perms={perms}
          day={day}
          askNext={askNext}
          // The panels' posts list; the calendar's months are read again by the row itself.
          onChanged={() => {
            void fetchShared(`${base}/content`, true).catch(() => undefined);
            onSaved?.();
          }}
          onDone={(saved, warnings) => {
            setOpen(false);
            if (saved) toast({ tone: warnings?.length ? "warning" : "success", title: saved, detail: [item.title, ...(warnings ?? []).map((w) => w.message)].join(". ") });
          }}
        />
    </DateDialog>
  );
}

/** A post that hasn't gone out can be deleted; a scheduled one only by who may publish (the server's deletePost decides). */
export const deletable = (p: { status: string; byHand?: boolean }, perms: readonly string[]) =>
  perms.includes("content.create") && p.status !== "PUBLISHED" && p.status !== "REVIEWED" && ((p.status !== "SCHEDULED" && !p.byHand) || perms.includes("publish.execute"));

/**
 * "Delete post" on an opened post that isn't published. It asks first, and says what goes with it; a refusal (it went
 * out meanwhile, its video is being made) shows in the dialog. A post someone else deleted first counts as deleted.
 */
export function DeletePostButton({ base, item, onDeleted }: { base: string; item: { id: string; title: string; status: string; opportunity?: { title: string } | null }; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} className="gap-1.5 border-destructive/50 text-destructive hover:bg-destructive/10">
        <Trash2 aria-hidden />
        Delete post
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this post?"
        description={<>&ldquo;{item.title}&rdquo; is deleted for good, with its brief, drafts and approvals.{item.status === "SCHEDULED" ? " It won’t go out." : ""}{item.opportunity ? " If it is its idea’s only post, the idea goes back to Ready to plan." : ""} This can&rsquo;t be undone.</>}
        confirmLabel="Delete post"
        cancelLabel="Keep it"
        onConfirm={async () => {
          try {
            await request(`${base}/content/${encodeURIComponent(item.id)}`, { method: "POST", body: JSON.stringify({ action: "remove" }) });
          } catch (e) {
            if (!(e instanceof ApiError && e.status === 404)) throw e;
          }
          onDeleted();
          toast({ tone: "success", title: "Post deleted", detail: item.title });
          void fetchShared(`${base}/content`, true).catch(() => undefined);
          refetchShared(`${base}/content?`, true);
          refetchShared(`${base}/opportunities`, true);
          refetchShared(`${base}/agents`, true);
          refetchShared(`${base}/content-workflows`, true);
        }}
      />
    </>
  );
}

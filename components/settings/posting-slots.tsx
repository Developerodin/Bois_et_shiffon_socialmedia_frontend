"use client";

import { useCallback, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageSection } from "@/components/ui/page-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { errorMessage, request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { dayName, draftValue, nextWeekdayAt, scheduleDirty, scheduleSummary, WEEK_ORDER, type ScheduleDraft } from "@/lib/posting-slots";
import { TIME_INPUT_PROPS, typedTime } from "@/lib/time-input";
import { yourTimeHint } from "@/lib/zoned-time";
import { DEFAULT_POSTING_TIME, type PostingSlots, type PostingSlotsDto } from "@/shared";

/**
 * Settings → Time & scheduling, under the time zone: the days and time the Planner dates the posts it plans on
 * (BrandProfile.postingSlots, GET/PUT .../posting-slots). The time is the business's wall clock in its saved zone
 * (`zone`, UTC while none is saved), with the viewer's own beside it when it differs. No days ticked = each channel's
 * usual days at 09:00 (saved as null; the server keeps no time then). Posts already dated keep their date. Editing:
 * the same permissions as the zone (context.edit or commercial.manage).
 */
export function PostingSlotsSection({ base, zone, zoneSet, pendingZone, viewer, canEdit }: {
  base: string;
  zone: string;
  zoneSet: boolean;
  /** A time zone picked above and not saved yet: the time stays in `zone` until it is. */
  pendingZone: string | null;
  viewer: string;
  canEdit: boolean;
}) {
  const url = `${base}/posting-slots`;
  const fetcher = useCallback(() => request<PostingSlotsDto>(url), [url]);
  const load = useLoad(fetcher);
  const [draft, setDraft] = useState<ScheduleDraft | null>(null);
  // What the last save stored (the PUT's answer); undefined: none this visit, the read stands.
  const [stored, setStored] = useState<PostingSlots | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // The save under way: a second Save (a double click, or the unsaved bar's) gets the same one.
  const inFlight = useRef<Promise<boolean> | null>(null);
  const ready = load.state.kind === "ready";
  const saved = stored !== undefined ? stored : ready ? (load.state as { data: PostingSlotsDto }).data.postingSlots : null;
  const shown: ScheduleDraft = draft ?? (saved ? { days: saved.days, time: saved.time } : { days: [], time: DEFAULT_POSTING_TIME });
  const value = draftValue(shown);
  const dirty = ready && scheduleDirty(shown, saved);

  function save(): Promise<boolean> {
    if (inFlight.current) return inFlight.current;
    // The bar's Save calls this too: check the time here, not only through the button's disabled state.
    const next = draftValue(shown);
    if (next === undefined) {
      setNote({ ok: false, text: "Enter the time as HH:mm, 24-hour (18:30)." });
      return Promise.resolve(false);
    }
    if (!scheduleDirty(shown, saved)) return Promise.resolve(true);
    const run = (async () => {
      setSaving(true);
      setNote(null);
      try {
        const answer = await request<PostingSlotsDto>(url, { method: "PUT", body: JSON.stringify({ postingSlots: next }) });
        setStored(answer.postingSlots);
        setDraft(null);
        setNote({ ok: true, text: answer.postingSlots ? "Saved." : "Saved. The Planner uses each channel's usual days." });
        return true;
      } catch (e) {
        setNote({ ok: false, text: errorMessage(e, "Couldn't save the posting schedule. Try again.") });
        return false;
      } finally {
        setSaving(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }
  useUnsavedGuard(canEdit && dirty, { label: "the posting schedule", save, discard: () => setDraft(null) });

  if (load.state.kind === "error") return <LoadError message="Couldn't read the posting schedule." onRetry={load.reload} />;
  if (load.state.kind === "forbidden") return null;
  if (!ready) return <ListSkeleton label="Loading the posting schedule" rows={1} />;

  const badge = dirty ? { tone: "muted" as const, text: "Unsaved change" } : saved ? { tone: "good" as const, text: "Custom days" } : { tone: "muted" as const, text: "Channel defaults" };
  const summary = scheduleSummary(value === undefined ? saved : value, zone);
  return (
    <PageSection
      id="posting-schedule"
      title="Default posting schedule"
      description="When the Planner dates the posts it plans."
      actions={<StatusBadge quiet tone={badge.tone}>{badge.text}</StatusBadge>}
    >
      <ScheduleEditor value={shown} onChange={(d) => (setDraft(d), setNote(null))} zone={zone} zoneSet={zoneSet} viewer={viewer} disabled={!canEdit || saving} />
      {pendingZone && <p className="mt-2 text-sm text-muted-foreground">Uses {zone} until you save the new time zone ({pendingZone}).</p>}
      <div className="mt-4 flex flex-col gap-1 rounded-xl bg-muted/60 p-4 text-sm" aria-live="polite">
        <p className="font-medium">{summary[0]}</p>
        {summary.slice(1).map((line) => (
          <p key={line} className="text-muted-foreground">{line}</p>
        ))}
      </div>
      {canEdit && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => void save()} disabled={saving || !dirty || value === undefined} aria-describedby={!dirty ? "posting-schedule-why" : undefined}>
            {saving ? "Saving…" : "Save schedule"}
          </Button>
          {shown.days.length > 0 && (
            <Button variant="ghost" onClick={() => (setDraft({ days: [], time: shown.time }), setNote(null))} disabled={saving}>
              Use channel defaults
            </Button>
          )}
          {dirty && (
            <Button variant="ghost" onClick={() => (setDraft(null), setNote(null))} disabled={saving}>
              Cancel
            </Button>
          )}
          {!dirty && !note && <p id="posting-schedule-why" className="text-xs text-muted-foreground">Change the days or the time to save.</p>}
          {note ? (
            <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
              {note.text}
            </p>
          ) : null}
        </div>
      )}
    </PageSection>
  );
}

/** The days and the time (one schedule; the section around it loads and saves). */
function ScheduleEditor({ value, onChange, zone, zoneSet, viewer, disabled }: {
  value: ScheduleDraft;
  onChange: (d: ScheduleDraft) => void;
  zone: string;
  zoneSet: boolean;
  viewer: string;
  disabled: boolean;
}) {
  const timeId = useId();
  const errorId = useId();
  const toggle = (d: number) => onChange({ ...value, days: value.days.includes(d) ? value.days.filter((x) => x !== d) : [...value.days, d].sort((a, b) => a - b) });
  const time = typedTime(value.time);
  const noDays = value.days.length === 0;
  // "= 04:30 your time" for the first ticked day (Monday first): the viewer's day can differ, so the hint names it.
  const first = WEEK_ORDER.find((d) => value.days.includes(d));
  const sample = time && first !== undefined ? nextWeekdayAt(first, time, zone) : null;
  const hint = sample ? yourTimeHint(sample.toISOString(), { brand: zone, viewer }) : null;
  return (
    <fieldset className="flex flex-col gap-4" disabled={disabled}>
      <legend className="sr-only">Posting schedule</legend>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Posting days</legend>
        {/* Chips match SegmentedRadios' pills (components/ui/segmented-radios.tsx); change both. */}
        <div className="flex flex-wrap gap-2">
          {WEEK_ORDER.map((d) => (
            <label
              key={d}
              className="flex min-h-11 min-w-12 cursor-pointer select-none items-center justify-center rounded-full border border-border px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground has-[:checked]:bg-accent has-[:checked]:text-foreground has-[:checked]:ring-1 has-[:checked]:ring-inset has-[:checked]:ring-control has-[:disabled]:cursor-not-allowed has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-card"
            >
              <input type="checkbox" className="sr-only" aria-label={dayName(d)} checked={value.days.includes(d)} onChange={() => toggle(d)} />
              <span aria-hidden>{dayName(d).slice(0, 3)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={timeId} className="text-sm font-medium">Preferred time</label>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Input
            id={timeId}
            {...TIME_INPUT_PROPS}
            className="h-11 w-24 tabular-nums"
            value={noDays ? DEFAULT_POSTING_TIME : value.time}
            disabled={disabled || noDays}
            aria-invalid={!noDays && !time}
            aria-describedby={!noDays && !time ? errorId : undefined}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            onBlur={() => time && time !== value.time && onChange({ ...value, time })}
          />
          <span className="text-sm text-muted-foreground">
            · {zone}
            {!zoneSet && " (no business time zone yet)"}
          </span>
          {hint && !noDays && <span className="text-xs text-muted-foreground">{hint}</span>}
        </div>
        {!noDays && !time && (
          <p id={errorId} className="text-xs text-destructive">
            Enter the time as HH:mm, 24-hour (18:30).
          </p>
        )}
        {noDays && <p className="text-xs text-muted-foreground">Channel defaults post at {DEFAULT_POSTING_TIME}.</p>}
      </div>
    </fieldset>
  );
}

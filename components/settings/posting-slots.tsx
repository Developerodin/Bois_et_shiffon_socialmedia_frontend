"use client";

import { useCallback, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageSection } from "@/components/ui/page-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { useReveal } from "@/components/ui/skeleton";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { request } from "@/components/settings/api";
import { SCHEDULE, SCHEDULE_LINE, ScheduleCardSkeleton } from "@/components/settings/settings-skeletons";
import { LoadError, SaveRow, useLoad, useSingleSave } from "@/components/settings/shared";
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
export function PostingSlotsSection({ base, zone, zoneSet, zoneUsable, pendingZone, viewer, canEdit, cacheKey }: {
  base: string;
  zone: string;
  zoneSet: boolean;
  /** False when this browser can't format the saved zone: it is named, and no time is worked out in it. */
  zoneUsable: boolean;
  /** A time zone picked above and not saved yet: the time stays in `zone` until it is. */
  pendingZone: string | null;
  viewer: string;
  canEdit: boolean;
  /** Settings' tab cache key: switching back to the tab shows the last schedule at once (owner A10). */
  cacheKey?: string;
}) {
  const url = `${base}/posting-slots`;
  const fetcher = useCallback(() => request<PostingSlotsDto>(url), [url]);
  const load = useLoad(fetcher, { cacheKey });
  const [draft, setDraft] = useState<ScheduleDraft | null>(null);
  // What the last save stored (the PUT's answer); undefined: none this visit, the read stands.
  const [stored, setStored] = useState<PostingSlots | null | undefined>(undefined);
  const ready = load.state.kind === "ready";
  const reveal = useReveal(load.state.kind === "loading");
  const saved = stored !== undefined ? stored : ready ? (load.state as { data: PostingSlotsDto }).data.postingSlots : null;
  const shown: ScheduleDraft = draft ?? (saved ? { days: saved.days, time: saved.time } : { days: [], time: DEFAULT_POSTING_TIME });
  const value = draftValue(shown);
  const dirty = ready && scheduleDirty(shown, saved);

  const { save: put, saving, note, setNote } = useSingleSave(async () => {
    const answer = await request<PostingSlotsDto>(url, { method: "PUT", body: JSON.stringify({ postingSlots: value }) });
    setStored(answer.postingSlots);
    setDraft(null);
    // The PUT's answer is the saved schedule: it goes into the tab cache now, so switching back never shows the old one.
    load.set(answer);
    return answer.postingSlots ? "Saved." : "Saved. The Planner uses each channel's usual days.";
  }, "Couldn't save the posting schedule. Try again.");

  function save(): Promise<boolean> {
    // The bar's Save calls this too: check the time here, not only through the button's disabled state. The fields are
    // disabled while a save is under way, so a second Save passes these checks and joins it.
    if (value === undefined) {
      setNote({ ok: false, text: "Enter the time as HH:mm, 24-hour (18:30)." });
      return Promise.resolve(false);
    }
    if (!scheduleDirty(shown, saved)) return Promise.resolve(true);
    return put();
  }
  const cancel = () => {
    setDraft(null);
    setNote(null);
  };
  useUnsavedGuard(canEdit && dirty, { label: "the posting schedule", save, discard: cancel });

  if (load.state.kind === "error") return <LoadError message="Couldn't read the posting schedule." onRetry={load.reload} />;
  if (load.state.kind === "forbidden") return null;
  if (!ready) return <ScheduleCardSkeleton edit={canEdit} />;

  const badge = dirty ? { tone: "muted" as const, text: "Unsaved change" } : saved ? { tone: "good" as const, text: "Custom days" } : { tone: "muted" as const, text: "Channel defaults" };
  const summary = scheduleSummary(value === undefined ? saved : value, zone);
  const yours = yourScheduleTime(shown, { zone, zoneUsable, viewer });
  return (
    <PageSection
      {...SCHEDULE}
      actions={<StatusBadge quiet tone={badge.tone} className={reveal}>{badge.text}</StatusBadge>}
    >
      {/* In the body, not the description prop, as in the time zone card: the title and the badge keep one line. */}
      <p className="mb-3 text-sm text-muted-foreground">{SCHEDULE_LINE}</p>
      <div className={reveal}>
        {/* Read-only people get the schedule as the sentence below, with their own time under it. */}
        {canEdit && <ScheduleEditor value={shown} onChange={(d) => (setDraft(d), setNote(null))} zone={zone} zoneSet={zoneSet} zoneUsable={zoneUsable} hint={yours} disabled={saving} />}
        {pendingZone && <p className="mt-2 text-sm text-muted-foreground">Uses {zone} until you save the new time zone ({pendingZone}).</p>}
        {/* Short by default (owner, 2026-12-07): the lead sentence, the rules behind a disclosure. */}
        <div className="mt-3 flex flex-col gap-1 rounded-xl bg-muted/60 p-3 text-sm">
          <p className="max-w-prose font-medium" aria-live="polite">{summary[0]}</p>
          {!canEdit && yours && <p className="text-xs text-muted-foreground">{yours}</p>}
          <details className="text-muted-foreground">
            <summary className="w-fit cursor-pointer rounded py-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              How the Planner picks dates
            </summary>
            <div className="mt-1 flex max-w-prose flex-col gap-1">
              {summary.slice(1).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </details>
        </div>
        {canEdit && (
          <SaveRow
            label="Save schedule"
            onSave={() => void save()}
            saving={saving}
            canSave={dirty && value !== undefined}
            showWhy={!dirty}
            why="Change the days or the time to save."
            whyId="posting-schedule-why"
            note={note}
          >
            {shown.days.length > 0 && (
              <Button variant="ghost" onClick={() => (setDraft({ days: [], time: shown.time }), setNote(null))} disabled={saving}>
                Use channel defaults
              </Button>
            )}
            {dirty && (
              <Button variant="ghost" onClick={cancel} disabled={saving}>
                Cancel
              </Button>
            )}
          </SaveRow>
        )}
      </div>
    </PageSection>
  );
}

/** "= 04:30 your time" for the first ticked day (Monday first): the viewer's day can differ, so the hint names it. */
function yourScheduleTime(value: ScheduleDraft, { zone, zoneUsable, viewer }: { zone: string; zoneUsable: boolean; viewer: string }) {
  const time = typedTime(value.time);
  const first = WEEK_ORDER.find((d) => value.days.includes(d));
  const sample = zoneUsable && time && first !== undefined ? nextWeekdayAt(first, time, zone) : null;
  return sample ? yourTimeHint(sample.toISOString(), { brand: zone, viewer }) : null;
}

/** The days and the time (one schedule; the section around it loads and saves). */
function ScheduleEditor({ value, onChange, zone, zoneSet, zoneUsable, hint, disabled }: {
  value: ScheduleDraft;
  onChange: (d: ScheduleDraft) => void;
  zone: string;
  zoneSet: boolean;
  zoneUsable: boolean;
  /** The viewer's own time beside the posting time (yourScheduleTime), when the two differ. */
  hint: string | null;
  disabled: boolean;
}) {
  const timeId = useId();
  const errorId = useId();
  const defaultsId = useId();
  const toggle = (d: number) => onChange({ ...value, days: value.days.includes(d) ? value.days.filter((x) => x !== d) : [...value.days, d].sort((a, b) => a - b) });
  const time = typedTime(value.time);
  const noDays = value.days.length === 0;
  return (
    // One row when the days and the time fit side by side, the time under the days when not (top-aligned, so the
    // legend and the label line up).
    <fieldset className="flex flex-wrap items-start gap-x-8 gap-y-4" disabled={disabled}>
      <legend className="sr-only">Posting schedule</legend>
      <fieldset className="flex min-w-0 flex-col">
        <legend className="mb-1.5 text-sm font-medium">Posting days</legend>
        <div className="flex flex-wrap gap-2">
          {WEEK_ORDER.map((d) => (
            <ToggleChip key={d} checked={value.days.includes(d)} onChange={() => toggle(d)} label={dayName(d)} className="min-w-12 select-none justify-center">
              <span aria-hidden>{dayName(d).slice(0, 3)}</span>
            </ToggleChip>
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
            aria-describedby={noDays ? defaultsId : !time ? errorId : undefined}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            onBlur={() => time && time !== value.time && onChange({ ...value, time })}
          />
          <span className="text-sm text-muted-foreground">
            {zone} time
            {!zoneSet && " (no business time zone yet)"}
            {!zoneUsable && " (this browser can't show the time there)"}
          </span>
          {hint && !noDays && <span className="text-xs text-muted-foreground">{hint}</span>}
        </div>
        {!noDays && !time && (
          <p id={errorId} className="text-xs text-destructive">
            Enter the time as HH:mm, 24-hour (18:30).
          </p>
        )}
        {noDays && <p id={defaultsId} className="text-xs text-muted-foreground">Channel defaults post at {DEFAULT_POSTING_TIME}.</p>}
      </div>
    </fieldset>
  );
}

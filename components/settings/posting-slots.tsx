"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage, request } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import { nextWeekdayAt } from "@/lib/posting-slots";
import { zoneName } from "@/lib/zone-options";
import { yourTimeHint } from "@/lib/zoned-time";
import { DEFAULT_POSTING_TIME, type PostingSlotsDto } from "@/shared";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
// Monday first, as the calendar shows the week.
const ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/**
 * Settings → Time zone, under the zone: the days and time the Planner dates new posts on (BrandProfile.postingSlots,
 * GET/PUT .../posting-slots). The time is the brand's wall clock, with the viewer's own beside it when it differs. Off
 * (never set or cleared): each channel's usual days at 09:00. Posts already dated keep their date. Editing: the same
 * permissions as the zone (context.edit or commercial.manage).
 */
export function PostingSlotsSection({ base, zones, canEdit }: { base: string; zones: { brand: string; viewer: string }; canEdit: boolean }) {
  const url = `${base}/posting-slots`;
  const fetcher = useCallback(() => request<PostingSlotsDto>(url), [url]);
  const load = useLoad(fetcher);
  const [draft, setDraft] = useState<{ days: number[]; time: string } | null>(null);
  // What the last save stored, until the reload lands (undefined: none this visit).
  const [stored, setStored] = useState<PostingSlotsDto["postingSlots"] | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  if (load.state.kind === "error") return <LoadError message="Couldn't read the posting days." onRetry={load.reload} />;
  if (load.state.kind === "forbidden") return null;
  if (load.state.kind !== "ready") return <ListSkeleton label="Loading the posting days" rows={1} />;
  const saved = stored !== undefined ? stored : load.state.data.postingSlots;
  const shown = draft ?? saved ?? { days: [], time: DEFAULT_POSTING_TIME };
  const changed = JSON.stringify(shown) !== JSON.stringify(saved ?? { days: [], time: DEFAULT_POSTING_TIME });
  const sample = shown.days.length ? nextWeekdayAt(shown.days[0]!, shown.time, zones.brand) : null;
  // "your time" for the first ticked day: the viewer's day can differ, so the hint names it ("= Mon 03:30 your time").
  const hint = sample ? yourTimeHint(sample.toISOString(), zones) : null;

  async function save(value: { days: number[]; time: string } | null) {
    setSaving(true);
    setNote(null);
    try {
      const answer = await request<PostingSlotsDto>(url, { method: "PUT", body: JSON.stringify({ postingSlots: value }) });
      setStored(answer.postingSlots);
      setDraft(null);
      load.reload();
      setNote({ ok: true, text: value ? "Saved. The Planner dates new posts on these days." : `Cleared. The Planner uses each channel's usual days at 09:00 ${zoneName(zones.brand)}.` });
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e, "Couldn't save the posting days. Try again.") });
    } finally {
      setSaving(false);
    }
  }

  const toggle = (d: number) => setDraft({ ...shown, days: shown.days.includes(d) ? shown.days.filter((x) => x !== d) : [...shown.days, d].sort((a, b) => a - b) });

  return (
    <section aria-labelledby="posting-slots-h" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-1">
        <h2 id="posting-slots-h" className="text-lg font-semibold">Preferred posting days and time</h2>
        <p className="text-sm text-muted-foreground">
          The agents&rsquo; Planner dates new posts on these days, at this time in {zoneName(zones.brand)}. Not set, each channel keeps its usual days at 09:00 {zoneName(zones.brand)}. The same days apply to every channel, one post per channel a day. Posts already on the calendar keep their date.
        </p>
      </div>
      <fieldset className="flex flex-col gap-3" disabled={!canEdit || saving}>
        <legend className="sr-only">Days</legend>
        <div className="flex flex-wrap gap-2">
          {ORDER.map((d) => (
            <label key={d} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-sm has-[:checked]:border-control has-[:disabled]:cursor-not-allowed">
              <input type="checkbox" className="size-4 accent-primary" checked={shown.days.includes(d)} onChange={() => toggle(d)} />
              {DAYS[d]}
            </label>
          ))}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Time ({zoneName(zones.brand)})</span>
          <Input type="time" className="w-32" value={shown.time} onChange={(e) => e.target.value && setDraft({ ...shown, time: e.target.value })} required />
          {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        </label>
      </fieldset>
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void save(shown)} disabled={saving || !changed || !shown.days.length}>
            {saving ? "Saving…" : "Save posting days"}
          </Button>
          {saved && (
            <Button variant="ghost" onClick={() => void save(null)} disabled={saving}>
              Use each channel&rsquo;s usual days
            </Button>
          )}
          {note ? (
            <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
              {note.text}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Ask someone who edits the business context or manages campaigns to change them.</p>
      )}
    </section>
  );
}

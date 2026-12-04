"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { brandBase } from "@/components/languages/languages";
import { errorMessage } from "@/components/settings/api";
import { ListSkeleton, LoadError } from "@/components/settings/shared";
import { saveBrandZone, useBrandZone } from "@/components/shell/brand-zone";
import { ZonePicker } from "@/components/shell/zone-picker";
import { PostingSlotsSection } from "@/components/settings/posting-slots";
import { zoneName } from "@/lib/zone-options";
import { canonicalZone, zoneLabel } from "@/lib/zoned-time";

/**
 * Settings → Time zone: the business's own zone. Every time in the product shows in it first (the viewer's own beside it
 * when different), posts and campaigns are entered in it, and agents plan its days in it. Unset, times are UTC.
 * Changing it keeps every saved moment: a 09:00 post then reads at that same moment in the new zone. Editing needs
 * context.edit or commercial.manage (the server's rule for the zone).
 */
export function TimeZoneTab({ workspaceId, brandId, canEdit }: { workspaceId: string; brandId: string; canEdit: boolean }) {
  const base = brandBase(workspaceId, brandId);
  const bz = useBrandZone(base);
  const [choice, setChoice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  if (bz.failed) return <LoadError message="Couldn't read the business's time zone." onRetry={bz.retry} />;
  if (bz.zone === undefined) return <ListSkeleton label="Loading the time zone" rows={1} />;
  // Unset: the picker starts on the viewer's own zone, the likeliest pick.
  // Today's name: the server may store the runtime's older spelling (Asia/Calcutta for Asia/Kolkata), the same zone.
  const current = bz.known && bz.set ? canonicalZone(bz.zone) : null;
  const shown = choice ?? current ?? canonicalZone(bz.viewer);
  const changed = shown !== current;

  async function save() {
    setSaving(true);
    setNote(null);
    try {
      await saveBrandZone(base, shown);
      setChoice(null);
      setNote({ ok: true, text: `Saved. Times now show in ${zoneName(shown)}.` });
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e, "Couldn't save the time zone. Try again.") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
    <section aria-labelledby="time-zone-h" className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-1">
        <h2 id="time-zone-h" className="text-lg font-semibold">
          Time zone
        </h2>
        <p className="text-sm text-muted-foreground">
          The business&rsquo;s own time zone, for everyone on its team. Every time shows in it first, with your own beside it when yours differs; post and campaign times are entered in it, and agents plan its days in it. Saved posts keep their moment: a 09:00 post then shows at that same moment in the new zone.
        </p>
      </div>
      <p className="text-sm">
        <span className="text-muted-foreground">Current: </span>
        {!bz.known ? "Couldn't be read" : current ? `${zoneName(current)} · ${zoneLabel(current)}` : <span className="font-medium">Not set — times show in UTC</span>}
      </p>
      {canEdit ? (
        <>
          <ZonePicker value={shown} onChange={setChoice} disabled={saving} />
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void save()} disabled={saving || !changed}>
              {saving ? "Saving…" : "Save time zone"}
            </Button>
            {note ? (
              <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
                {note.text}
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Ask someone who edits the business context or manages campaigns to change it.</p>
      )}
    </section>
    {bz.known && <PostingSlotsSection base={base} zones={{ brand: current ?? "UTC", viewer: bz.viewer }} canEdit={canEdit} />}
    </div>
  );
}

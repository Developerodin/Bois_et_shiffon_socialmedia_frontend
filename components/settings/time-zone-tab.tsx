"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { brandBase } from "@/components/languages/languages";
import { errorMessage } from "@/components/settings/api";
import { ListSkeleton, LoadError } from "@/components/settings/shared";
import { PostingSlotsSection } from "@/components/settings/posting-slots";
import { ZoneCombobox } from "@/components/settings/zone-combobox";
import { ZonePreview } from "@/components/settings/zone-preview";
import { saveBrandZone, useBrandZone, type BrandZone } from "@/components/shell/brand-zone";
import { buildZoneIndex, type ZoneEntry } from "@/lib/zone-options";
import { zoneSectionState, type ZoneSectionState } from "@/lib/zone-section";
import type { Tone } from "@/lib/status";

/** Who can change these, for read-only roles. */
const ASK = "Ask someone who edits the business context or manages campaigns to change these.";

const BADGE: Record<ZoneSectionState["kind"], { tone: Tone; text: string }> = {
  unknown: { tone: "bad", text: "Couldn't read" },
  unset: { tone: "warn", text: "Not set · UTC" },
  saved: { tone: "good", text: "Saved" },
  changed: { tone: "muted", text: "Unsaved change" },
};

/**
 * Settings → Time & scheduling (tab key `timezone`): the business's own time zone, then the days and time the Planner
 * dates posts on. Every time in the product shows in the zone first (the viewer's own beside it when different), posts
 * and campaigns are entered in it, and agents plan its days in it; unset, times are UTC. Changing it keeps every saved
 * moment. The two sections save on their own (GET/PUT .../time-zone and .../posting-slots). Editing needs
 * context.edit or commercial.manage (the server's rule for both).
 */
export function TimeZoneTab({ workspaceId, brandId, canEdit }: { workspaceId: string; brandId: string; canEdit: boolean }) {
  const base = brandBase(workspaceId, brandId);
  const bz = useBrandZone(base);
  // The zone picked and not saved yet: the schedule section names it ("until you save the new time zone").
  const [draft, setDraft] = useState<string | null>(null);

  if (bz.failed) return <LoadError message="Couldn't read the business's time zone." onRetry={bz.retry} />;
  if (bz.zone === undefined) return <ListSkeleton label="Loading the time zone" rows={2} />;
  const state = zoneSectionState({ known: bz.known, stored: bz.stored, draft });
  // The schedule's time is read in the saved zone (UTC while none), never in a picked one.
  const scheduleZone = state.saved && state.savedUsable ? state.saved : "UTC";
  return (
    <div className="flex flex-col gap-5">
      {/* The page's line for this tab (owner, 2026-12-07). PageHeader doesn't show its context line, so it sits here. */}
      <p className="text-sm text-muted-foreground">Configure your business time zone and the default posting schedule used by your AI agents.</p>
      <TimeZoneSection base={base} bz={bz} state={state} setDraft={setDraft} canEdit={canEdit} />
      {bz.known && (
        <PostingSlotsSection
          base={base}
          zone={scheduleZone}
          zoneSet={!!state.saved}
          pendingZone={state.dirty ? state.shown : null}
          viewer={bz.viewer}
          canEdit={canEdit}
        />
      )}
      {!canEdit && <p className="text-sm text-muted-foreground">{ASK}</p>}
    </div>
  );
}

function TimeZoneSection({ base, bz, state, setDraft, canEdit }: { base: string; bz: BrandZone; state: ZoneSectionState; setDraft: (zone: string | null) => void; canEdit: boolean }) {
  const [index, setIndex] = useState<ZoneEntry[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // The save under way: a second Save (a double click, or the unsaved bar's Save beside the button) gets the same one.
  const inFlight = useRef<Promise<boolean> | null>(null);
  const editable = canEdit && state.kind !== "unknown";

  // The search entries (and the preview's country) load with the tab; their names fill in later, in idle time.
  useEffect(() => {
    let live = true;
    void buildZoneIndex().then((i) => live && setIndex(i));
    return () => {
      live = false;
    };
  }, []);

  function save(): Promise<boolean> {
    if (inFlight.current) return inFlight.current;
    if (!state.dirty) return Promise.resolve(true);
    const zone = state.shown;
    const run = (async () => {
      setSaving(true);
      setNote(null);
      try {
        await saveBrandZone(base, zone);
        setDraft(null);
        setNote({ ok: true, text: `Saved. Times now show in ${zone}.` });
        return true;
      } catch (e) {
        setNote({ ok: false, text: errorMessage(e, "Couldn't save the time zone. Try again.") });
        return false;
      } finally {
        setSaving(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }
  useUnsavedGuard(editable && state.dirty, { label: "the time zone", save, discard: () => setDraft(null) });

  const badge = BADGE[state.kind];
  const entry = index?.find((e) => e.id === state.shown);
  const previewNote =
    state.kind === "unknown"
      ? "Couldn't read the business's time zone: times show in your own zone for now."
      : state.kind === "unset"
        ? "The calendar and agents use UTC until you save a time zone."
        : state.kind === "changed"
          ? `Saved: ${state.saved ?? "none (UTC)"}.`
          : null;

  return (
    <PageSection
      id="time-zone"
      title="Business time zone"
      description="Used for the calendar, new posts and agent planning."
      actions={<StatusBadge quiet tone={badge.tone}>{badge.text}</StatusBadge>}
    >
      <div className="@container">
        <div className="grid gap-4 @2xl:grid-cols-2">
          {editable ? (
            <ZoneCombobox
              index={index}
              value={state.shown === "UTC" && !state.saved && !state.dirty ? null : state.shown}
              saved={state.saved}
              browser={bz.viewer}
              onPick={(zone) => {
                setNote(null);
                setDraft(zone === state.saved ? null : zone);
              }}
              disabled={saving}
            />
          ) : (
            <div />
          )}
          <ZonePreview zone={state.kind === "unknown" ? bz.viewer : state.shown} entry={entry} note={previewNote} />
        </div>
      </div>
      {editable && state.dirty && (
        <div id="time-zone-notice" className="mt-4 flex flex-col gap-1 rounded-xl border border-border p-3 text-sm">
          <p>Posts already scheduled keep their exact moment. Their local times may read differently.</p>
          <p>Future planning, the calendar and your preferred posting time will use {state.shown}.</p>
        </div>
      )}
      {editable && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => void save()} disabled={saving || !state.dirty} aria-describedby={!state.dirty ? "time-zone-why" : undefined}>
            {saving ? "Saving…" : "Save time zone"}
          </Button>
          {state.dirty && (
            <Button variant="ghost" onClick={() => (setDraft(null), setNote(null))} disabled={saving}>
              Cancel
            </Button>
          )}
          {!state.dirty && !note && (
            <p id="time-zone-why" className="text-xs text-muted-foreground">
              Pick a time zone to change it.
            </p>
          )}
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

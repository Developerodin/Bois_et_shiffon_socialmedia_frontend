"use client";

import { useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { brandBase } from "@/components/languages/languages";
import { LoadCacheContext, LoadError, SaveRow, useSingleSave } from "@/components/settings/shared";
import { PostingSlotsSection } from "@/components/settings/posting-slots";
import { TIME_COLUMNS, TIME_INTRO, TimeSkeleton, ZONE, ZONE_LINE } from "@/components/settings/settings-skeletons";
import { SettingsTab } from "@/components/settings/settings-frame";
import { ZoneCombobox } from "@/components/settings/zone-combobox";
import { ZonePreview } from "@/components/settings/zone-preview";
import { saveBrandZone, useBrandZone, type BrandZone } from "@/components/shell/brand-zone";
import { buildZoneIndex, type ZoneEntry } from "@/lib/zone-options";
import { zoneSectionState, type ZoneSectionState } from "@/lib/zone-section";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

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
  const cacheKey = `timezone-slots:${workspaceId}:${brandId}`;
  const cache = useContext(LoadCacheContext);
  // The tab's first opening follows a skeleton, the board's even when the shell has read the zone already: the zone is
  // revealed then. Later the schedule is in the tab cache, and both show at once.
  const [first] = useState(() => !cache?.has(cacheKey));

  // As before the frame: a failed read shows no intro line.
  if (bz.failed) return <SettingsTab><LoadError message="Couldn't read the business's time zone." onRetry={bz.retry} /></SettingsTab>;
  if (bz.zone === undefined) return <TimeSkeleton edit={canEdit} />;
  const state = zoneSectionState({ known: bz.known, stored: bz.stored, draft });
  // The schedule's time is read in the saved zone (UTC while none), never in a picked one. A saved zone this browser
  // can't use is still named, never shown as UTC.
  const scheduleZone = state.saved ?? "UTC";
  return (
    <SettingsTab intro={TIME_INTRO}>
      {/* Its own container (time) under the tab's (settings): two names on one element don't combine. Both are the tab's width. */}
      <div className="@container/time flex flex-col gap-5">
        {/* Two columns only when the tab is at least 896 px wide (@4xl/time) AND the viewport is xl (1280 px), where the
            assistant docks (XL in lib/media-query.ts, used by the shell). Below xl it stacks even when the tab is wide
            (1024×768: owner, 2026-12-07). Only with both cards mounted: "Couldn't read" shows the zone card alone. */}
        <div className={cn("grid gap-5", bz.known && TIME_COLUMNS)}>
          <TimeZoneSection base={base} bz={bz} state={state} setDraft={setDraft} canEdit={canEdit} reveal={first ? "skeleton-reveal" : undefined} />
          {bz.known && (
            <PostingSlotsSection
              base={base}
              zone={scheduleZone}
              zoneSet={!!state.saved}
              zoneUsable={state.savedUsable}
              pendingZone={state.dirty ? state.shown : null}
              viewer={bz.viewer}
              canEdit={canEdit}
              cacheKey={cacheKey}
            />
          )}
        </div>
        {!canEdit && <p className="max-w-prose text-sm text-muted-foreground">{ASK}</p>}
      </div>
    </SettingsTab>
  );
}

function TimeZoneSection({ base, bz, state, setDraft, canEdit, reveal }: { base: string; bz: BrandZone; state: ZoneSectionState; setDraft: (zone: string | null) => void; canEdit: boolean; reveal?: string }) {
  const [index, setIndex] = useState<ZoneEntry[] | null>(null);
  const { save: put, saving, note, setNote } = useSingleSave(async () => {
    const zone = state.shown;
    await saveBrandZone(base, zone);
    setDraft(null);
    return `Saved. Times now show in ${zone}.`;
  }, "Couldn't save the time zone. Try again.");
  const editable = canEdit && state.kind !== "unknown";

  // The search entries (and the preview's country) load with the tab; their names fill in later, in idle time.
  useEffect(() => {
    let live = true;
    void buildZoneIndex().then((i) => live && setIndex(i));
    return () => {
      live = false;
    };
  }, []);

  // Nothing changed: nothing to send (a save under way keeps the section dirty, so a second Save joins it).
  const save = (): Promise<boolean> => (state.dirty ? put() : Promise.resolve(true));
  const cancel = () => {
    setDraft(null);
    setNote(null);
  };
  useUnsavedGuard(editable && state.dirty, { label: "the time zone", save, discard: cancel });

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
      {...ZONE}
      actions={<StatusBadge quiet tone={badge.tone} className={reveal}>{badge.text}</StatusBadge>}
    >
      {/* In the body, not the description prop: the header then holds only the title and the badge, which stay on one
          line in a half-width card (PageSection's header wraps the badge under a wide description). */}
      <p className="mb-3 text-sm text-muted-foreground">{ZONE_LINE}</p>
      <div className={reveal}>
        <div className="@container">
          <div className="grid items-start gap-4 @3xl:grid-cols-2">
            {editable ? (
              <ZoneCombobox
                index={index}
                value={state.kind === "unset" ? null : state.shown}
                saved={state.saved}
                browser={bz.viewer}
                onPick={(zone) => {
                  setNote(null);
                  setDraft(zone === state.saved ? null : zone);
                }}
                disabled={saving}
              />
            ) : (
              // Holds the picker's place for an editor whose zone couldn't be read; read-only people get only the preview.
              canEdit && <div />
            )}
            <ZonePreview zone={state.kind === "unknown" ? bz.viewer : state.shown} entry={entry} note={previewNote} />
          </div>
        </div>
        {editable && state.dirty && (
          <div id="time-zone-notice" className="mt-3 flex flex-col gap-1 rounded-xl border border-border p-3 text-sm">
            <p className="max-w-prose">Posts already scheduled keep their exact moment. Their local times may read differently.</p>
            <p className="max-w-prose">Future planning, the calendar and your preferred posting time will use {state.shown}.</p>
          </div>
        )}
        {editable && (
          <SaveRow
            label="Save time zone"
            onSave={() => void save()}
            saving={saving}
            canSave={state.dirty}
            showWhy={!state.dirty}
            why="Pick a time zone to change it."
            whyId="time-zone-why"
            note={note}
          >
            {state.dirty && (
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

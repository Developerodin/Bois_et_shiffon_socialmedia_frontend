import { canonicalZone, usableZone } from "@/lib/zoned-time";

/** Where Settings' time zone section stands: what was read, what is saved, and what the person picked. */
export type ZoneSectionState = {
  /**
   * unknown: the read failed or isn't allowed (never offered for saving); unset: no zone saved and none picked;
   * saved: the saved zone, unchanged; changed: a picked zone that isn't saved yet.
   */
  kind: "unknown" | "unset" | "saved" | "changed";
  /** The saved zone by today's name; null when none is saved (times then are UTC). */
  saved: string | null;
  /** The zone the preview shows: the pick, else the saved one, else UTC. */
  shown: string;
  dirty: boolean;
  /** False when the saved zone is one this browser can't format (it is still named, never shown as "Not set"). */
  savedUsable: boolean;
};

/**
 * `known`, `stored`: from useBrandZone (stored: the server's zone even when this browser can't use it). `draft`: the
 * zone picked and not saved, or null. An old spelling ("Asia/Calcutta") equals today's ("Asia/Kolkata").
 */
export function zoneSectionState({ known, stored, draft }: { known: boolean; stored: string | null | undefined; draft: string | null }): ZoneSectionState {
  if (!known) return { kind: "unknown", saved: null, shown: "UTC", dirty: false, savedUsable: true };
  const saved = stored ? canonicalZone(stored) : null;
  const pick = draft ? canonicalZone(draft) : null;
  const dirty = pick !== null && pick !== saved;
  return {
    kind: dirty ? "changed" : saved ? "saved" : "unset",
    saved,
    shown: (dirty ? pick : saved) ?? "UTC",
    dirty,
    savedUsable: !saved || usableZone(saved) !== null,
  };
}

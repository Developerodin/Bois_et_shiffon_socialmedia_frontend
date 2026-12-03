import { PLATFORM_CHANNELS, PLATFORM_KEYS, UNASSIGNED_PLATFORM, isPlatformKey, type PlatformKey } from "@/shared";
import { channelIcon, type ChannelIcon } from "@/lib/post-labels";

/**
 * The filter by platform's logic, apart from any one list (the Ideas panel today; the calendar and approvals later):
 * the options from the server's counts, the search, the chips and the keyboard. The component is
 * components/filters/platform-filter.tsx; the server's twin is server/content/platform-filter.ts.
 * A selection is a list of values: platform keys (PLATFORM_CHANNELS) and UNASSIGNED_PLATFORM.
 */

export const PLATFORM_LABEL: Record<PlatformKey, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  pinterest: "Pinterest",
  threads: "Threads",
  linkedin: "LinkedIn",
  x: "X",
  youtube: "YouTube",
};
export const UNASSIGNED_LABEL = "Unassigned";

export type PlatformOption = { value: string; label: string; count: number; icon: ChannelIcon | null };
/** The server's counts (IdeaFacets-shaped): each platform the rows are on, and the rows on none. */
export type PlatformCounts = { platforms: readonly { key: string; count: number }[]; unassigned: number };

export const platformLabel = (v: string): string => (v === UNASSIGNED_PLATFORM ? UNASSIGNED_LABEL : isPlatformKey(v) ? PLATFORM_LABEL[v] : v);

/**
 * The options: only the platforms the server counted (the rows actually have them), plus Unassigned when some rows
 * are on none, in PLATFORM_KEYS order. A chosen value the counts no longer have stays, at 0, so it can be taken off.
 * A value that is no platform at all (an old saved one) is never offered.
 */
export function platformOptions(counts: PlatformCounts | null, selected: readonly string[]): PlatformOption[] {
  const count = new Map((counts?.platforms ?? []).map((p) => [p.key, p.count]));
  const out: PlatformOption[] = [];
  for (const k of PLATFORM_KEYS) {
    if ((count.get(k) ?? 0) > 0 || selected.includes(k)) out.push({ value: k, label: PLATFORM_LABEL[k], count: count.get(k) ?? 0, icon: channelIcon(PLATFORM_CHANNELS[k][0]) });
  }
  if ((counts?.unassigned ?? 0) > 0 || selected.includes(UNASSIGNED_PLATFORM)) out.push({ value: UNASSIGNED_PLATFORM, label: UNASSIGNED_LABEL, count: counts?.unassigned ?? 0, icon: null });
  return out;
}

/** The options whose name contains the search, ignoring case and accents. */
export function searchOptions<T extends { label: string }>(options: readonly T[], query: string): T[] {
  const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const q = fold(query);
  return q ? options.filter((o) => fold(o.label).includes(q)) : [...options];
}

const ORDER: readonly string[] = [...PLATFORM_KEYS, UNASSIGNED_PLATFORM];
/** Only the values a filter knows (a saved selection may hold one that is gone), each once, in option order. */
export const cleanSelection = (values: readonly unknown[]): string[] => ORDER.filter((v) => values.includes(v));

/** A value on or off, the selection kept in option order (so the chips and the query don't depend on click order). */
export const toggleValue = (selected: readonly string[], value: string): string[] =>
  cleanSelection(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

/** The selection as the server's query parameters (`platforms` OR'd, `unassigned`), empty when nothing is chosen. */
export function platformParams(selected: readonly string[]): [string, string][] {
  const keys = selected.filter(isPlatformKey);
  return [...(keys.length ? [["platforms", keys.join(",")] as [string, string]] : []), ...(selected.includes(UNASSIGNED_PLATFORM) ? [["unassigned", "1"] as [string, string]] : [])];
}

/**
 * The listbox's active option after a key (ArrowDown/Up wrap, Home, End); -1 is none (the search box alone).
 * null: a key the list doesn't handle.
 */
export function nextActive(key: string, active: number, length: number): number | null {
  if (!length) return key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End" ? -1 : null;
  if (key === "ArrowDown") return active < 0 || active >= length - 1 ? 0 : active + 1;
  if (key === "ArrowUp") return active <= 0 ? length - 1 : active - 1;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return null;
}

/** The trigger's words: "Platforms", or "Instagram", or "Instagram +2" when several are chosen. */
export function triggerLabel(selected: readonly string[], noun = "Platforms"): string {
  if (!selected.length) return noun;
  return selected.length === 1 ? platformLabel(selected[0]) : `${platformLabel(selected[0])} +${selected.length - 1}`;
}

/** Where focus goes after a chip at `index` is removed from `count` chips: the next chip, else the one before, else nowhere (-1). */
export const focusAfterRemove = (index: number, count: number): number => (count <= 1 ? -1 : index < count - 1 ? index : index - 1);

/**
 * Where the popover sits, in viewport pixels (it is fixed, outside any panel that would clip it): lined up with the
 * trigger's right edge, at most `width` wide and never past an 8 px margin; below the trigger, or above it when there is
 * more room there and too little below; never taller than that room.
 */
export function popoverPlacement(t: { top: number; bottom: number; right: number }, vw: number, vh: number, width = 288, want = 360) {
  const m = 8;
  const w = Math.min(width, vw - 2 * m);
  const left = Math.min(Math.max(t.right - w, m), vw - w - m);
  const below = vh - t.bottom - 4 - m;
  const above = t.top - 4 - m;
  return below >= Math.min(want, 240) || below >= above
    ? { left, width: w, top: t.bottom + 4, maxHeight: Math.max(below, 120) }
    : { left, width: w, bottom: vh - t.top + 4, maxHeight: above };
}

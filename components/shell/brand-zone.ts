"use client";

import { useCallback, useMemo } from "react";
import { request } from "@/components/settings/api";
import { JOB_INTERVALS, putShared, refetchShared, useJob } from "@/components/workspace/use-job";
import { bothTimes, brandZoneOf, browserZone, yourTime, yourTimeHint, type TimeStyle, type Zones } from "@/lib/zoned-time";
import type { BrandZoneDto } from "@/shared";

/**
 * The server's answer for the brand's zone (GET/PUT .../time-zone: BrandZoneDto). Read loosely: an older server's
 * campaigns read sends only `timeZone` (null = unset).
 */
type BrandZoneAnswer = Partial<Omit<BrandZoneDto, "timeZone">> & { timeZone?: string | null };

export type BrandZone = {
  /** The brand's zone; undefined while it is read. UTC when the brand never set one (`set` false). */
  zone: string | undefined;
  /** The brand chose its zone. False: times are in UTC and the apps offer the setting. */
  set: boolean;
  /** The read answered. False when it failed or isn't allowed: times then show in the viewer's zone alone, as before. */
  known: boolean;
  /** The viewer's own zone (their browser's). */
  viewer: string;
  /**
   * The zone as the server stored it, when the brand set one, even one this browser can't use (`zone` then reads UTC
   * and `set` false); null when never set; undefined while unknown. For Settings, which names the stored zone.
   */
  stored?: string | null;
  /**
   * The read failed (not "forbidden"): the calendar and the date inputs show it with Retry rather than guess; passive
   * time text shows the viewer's zone alone meanwhile.
   */
  failed: boolean;
  /** Read again (after `failed`). */
  retry: () => void;
};

export const zoneUrl = (base: string) => `${base}/time-zone`;
// An object, never the bare zone: useJob's done() sees a cached answer even for an unset (null) zone, so it stops.
const pick = (d: BrandZoneAnswer): BrandZoneAnswer => ({ timeZone: d.timeZone ?? null, timeZoneSet: d.timeZoneSet });
/** useJob's `done` for a read that needs no polling once it has answered (the post-date row uses it too). */
export const READ_ONCE = () => true;
/** useJob's `stopOn` for a forbidden or missing read: it won't answer differently on a retry or the next poll. */
export const STOP_GONE = [403, 404] as const;
// One read per brand per page load (READ_ONCE): every panel shares it (useJob's per-URL cache); a save puts the new
// answer in it. A forbidden or missing read stops (STOP_GONE).

/**
 * The brand's time zone, the one source for every time the web shows (owner, 2026-12-04: the brand's zone first, the
 * viewer's own beside it). `base`: the brand's API path (/api/v1/workspaces/{w}/brands/{b}); null with no brand, and then
 * the viewer's zone stands in. Read from GET .../time-zone; a server without that route (404) is asked through the
 * campaigns read, which has always carried the zone.
 * Failure modes: a failed or forbidden read is "unknown", never "unset": times show in the viewer's zone alone and no
 * prompt to set the zone appears.
 */
export function useBrandZone(base: string | null): BrandZone {
  const viewer = browserZone();
  const own = useJob(base ? zoneUrl(base) : "", { pick: pick as (d: never) => BrandZoneAnswer, done: READ_ONCE, intervals: JOB_INTERVALS.tasks, stopOn: STOP_GONE, off: !base });
  const old = !!base && own.failed && own.status === 404;
  const viaCampaigns = useJob(base ? `${base}/campaigns` : "", { pick: pick as (d: never) => BrandZoneAnswer, done: READ_ONCE, intervals: JOB_INTERVALS.tasks, stopOn: STOP_GONE, off: !old });
  const answer = own.data ?? (old ? viaCampaigns.data : null);
  const job = old ? viaCampaigns : own;
  const failed = job.failed;
  // Forbidden (a role without brand.read): nothing to retry, times show in the viewer's zone.
  const forbidden = failed && job.status === 403;
  const reload = job.reload;
  const retry = useCallback(() => void reload(), [reload]);
  return useMemo(() => {
    if (!base || (!answer && forbidden)) return { zone: viewer, set: true, known: false, viewer, failed: false, retry };
    if (!answer && failed) return { zone: viewer, set: true, known: false, viewer, failed: true, retry };
    if (!answer) return { zone: undefined, set: true, known: false, viewer, failed: false, retry };
    const { zone, set } = brandZoneOf(answer);
    const stored = (answer.timeZoneSet ?? answer.timeZone != null) ? (answer.timeZone ?? null) : null;
    return { zone, set, known: true, viewer, failed: false, retry, stored };
  }, [base, answer, failed, forbidden, viewer, retry]);
}

export type BrandTimes = BrandZone & {
  /** `iso` in the brand's zone in `style`, the viewer's time beside it when it differs (bothTimes). */
  fmt: (iso: string, style?: TimeStyle) => string;
  /** "14:30 your time" or null: for a tooltip or a second line where the compact form has no room. */
  yours: (iso: string) => string | null;
  /** "= 14:30 your time" or null: under a time typed in the brand's zone. */
  hint: (iso: string) => string | null;
  zones: Zones;
};

/**
 * Formatters bound to the brand's zone and the viewer's. While the zone is read, times show in the viewer's zone alone,
 * as they did before; when it can't be read, the same, marked "your time". The calendar and the date inputs wait for
 * it (or show Retry) instead.
 */
export function useBrandTimes(base: string | null): BrandTimes {
  const bz = useBrandZone(base);
  const zones = useMemo<Zones>(() => ({ brand: bz.zone ?? bz.viewer, viewer: bz.viewer }), [bz.zone, bz.viewer]);
  // A failed read shows the viewer's clock, said so, never passed off as the brand's.
  const failed = bz.failed;
  const fmt = useCallback((iso: string, style: TimeStyle = "dayTime") => {
    const text = bothTimes(iso, zones, style);
    return failed && style !== "date" ? `${text} your time` : text;
  }, [zones, failed]);
  const yours = useCallback((iso: string) => yourTime(iso, zones), [zones]);
  const hint = useCallback((iso: string) => yourTimeHint(iso, zones), [zones]);
  return useMemo(() => ({ ...bz, fmt, yours, hint, zones }), [bz, fmt, yours, hint, zones]);
}

/**
 * Set the brand's zone (context.edit or commercial.manage): PUT .../time-zone, or the campaigns route on a server without it. Every
 * panel reading the zone shows the new one at once; the calendar's months and the campaigns read again.
 */
export async function saveBrandZone(base: string, timeZone: string): Promise<void> {
  const body = JSON.stringify({ timeZone });
  let answer: BrandZoneAnswer;
  try {
    answer = await request<BrandZoneAnswer>(zoneUrl(base), { method: "PUT", body });
  } catch (e) {
    if (!(e instanceof Error && "status" in e && (e as { status: number }).status === 404)) throw e;
    answer = await request<BrandZoneAnswer>(`${base}/campaigns/time-zone`, { method: "PUT", body });
  }
  putShared(zoneUrl(base), { timeZone: answer.timeZone, timeZoneSet: true });
  refetchShared(`${base}/campaigns`);
  refetchShared(`${base}/content`);
  refetchShared(`${base}/upcoming`);
}

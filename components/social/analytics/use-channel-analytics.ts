"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, request } from "@/components/settings/api";
import { comparable, type Load } from "@/lib/analytics-channels";
import type { ChannelAnalyticsDto } from "@/shared";

// One read per account and range for the page's life: going back is instant (the server caches 15 minutes too).
// `data`: once it is in, so a kept range shows without a frame of skeleton.
type Kept = { read: Promise<ChannelAnalyticsDto>; data?: ChannelAnalyticsDto };
const cache = new Map<string, Kept>();
function load(base: string, id: string, days: number) {
  const key = `${base}|${id}|${days}`;
  const held = cache.get(key);
  if (held) return held.read;
  const entry: Kept = { read: request<ChannelAnalyticsDto>(`${base}/insights/channel?channel=${id}&days=${days}`) };
  // A failure isn't kept: the next look asks again.
  entry.read.then((data) => (entry.data = data), () => cache.get(key) === entry && cache.delete(key));
  cache.set(key, entry);
  return entry.read;
}

/**
 * One channel's numbers over `days` (GET insights/channel), read only while `on` (a known missing connection isn't
 * asked about). The state belongs to its account: another one reads as loading at once, never the last one's numbers for
 * a moment. Another range of the same account keeps the last numbers, `stale`, until its own arrive (as the report tabs).
 */
export function useChannelAnalytics(base: string, id: string, days: number, on: boolean): { load: Load; retry: () => void; stale: boolean } {
  const account = `${base}|${id}`;
  const key = `${account}|${days}`;
  const [state, setState] = useState<{ account: string; key: string; load: Load }>({ account, key, load: { kind: "loading" } });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    load(base, id, days).then(
      (data) => live && setState({ account, key, load: { kind: "ready", data } }),
      (e: unknown) => live && setState({ account, key, load: { kind: "error", message: e instanceof ApiError ? e.message : "Couldn't read these numbers. Try again." } }),
    );
    return () => {
      live = false;
    };
  }, [base, id, days, on, nonce, account, key]);
  // Try again asks afresh: a kept answer (even a partial one) would only come back the same.
  const retry = useCallback(() => {
    cache.delete(`${base}|${id}|${days}`);
    setState({ account, key, load: { kind: "loading" } });
    setNonce((x) => x + 1);
  }, [base, id, days, account, key]);
  const kept = cache.get(key)?.data;
  if (kept && (state.key !== key || state.load.kind === "loading")) return { load: { kind: "ready", data: kept }, retry, stale: false };
  const stale = state.key !== key && state.account === account && state.load.kind === "ready";
  return { load: state.key === key || stale ? state.load : { kind: "loading" }, retry, stale };
}

/**
 * The same account over twice the days, for the previous period's figures (lib/analytics-channels previousPeriod).
 * Asked only once the period's own read is in (`after`) and only for periods with room for it (7 and 14 days; the
 * 14-day one is the 28-day view's read, so it is often already kept). A failure just means no comparison.
 */
export function useWideRead(base: string, id: string, days: number, after: boolean): ChannelAnalyticsDto | null {
  const key = `${id}:${days}`;
  const [wide, setWide] = useState<{ key: string; data: ChannelAnalyticsDto } | null>(null);
  useEffect(() => {
    if (!after || !comparable(days)) return;
    let live = true;
    load(base, id, days * 2).then(
      (data) => live && setWide({ key, data }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [base, id, days, after, key]);
  return wide?.key === key ? wide.data : null;
}

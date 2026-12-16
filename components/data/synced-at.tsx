"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Clock, LoaderCircle, RefreshCw } from "lucide-react";
import { FixProblem } from "@/components/data/fix-problem";
import { ApiError, errorMessage, request, type Connection } from "@/components/settings/api";
import type { PickProvider } from "@/components/settings/pick-source-dialog";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { DATA_SYNC_ERRORS, SYNC_PROVIDER, type DataSourceDto, type DataSourceKind, type DataSyncResult, type DataSyncRun } from "@/shared";
import { knownProblem } from "@/lib/known-problem";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { bothTimes, yourTime, type Zones } from "@/lib/zoned-time";

/** A time in the brand's zone, the viewer's beside it when it differs: "12:04 (07:34 your time)". */
const clockIn = (iso: string, zones: Zones, now: number) => bothTimes(iso, zones, "clock", { now: new Date(now) });

/**
 * "12:04 – 12:06 (07:34 – 07:36 your time)", or only the end when the start isn't recorded (runs from before it was).
 * One bracket for the span, so the two ends don't each carry one.
 */
function runSpan(startedAt: string | null | undefined, at: string, zones: Zones, now: number) {
  if (!startedAt) return `ended ${clockIn(at, zones, now)}`;
  const brand = (iso: string) => clockIn(iso, { brand: zones.brand, viewer: zones.brand }, now);
  const from = yourTime(startedAt, zones, { now: new Date(now) });
  const to = yourTime(at, zones, { now: new Date(now) });
  const yours = from && to ? ` (${from.replace(/ your time$/, "")} – ${to})` : "";
  return `${brand(startedAt)} – ${brand(at)}${yours}`;
}

/** The choice in Connections a kind's account or website is made in. */
const PICK: Partial<Record<DataSourceKind, PickProvider>> = { SEARCH_CONSOLE: "GOOGLE", META_ADS: "META_ADS", GOOGLE_ADS: "GOOGLE_ADS" };

/**
 * The ad account a Meta Ads source reads, as its connection has it ("act_123"). The source's label is its connection's
 * name: several of that name, or several and none of it, and nothing is guessed.
 */
async function adAccountOf(base: string, label: string | null | undefined): Promise<string | undefined> {
  const { connections } = await request<{ connections: Connection[] }>(`${base}/connections`);
  const meta = connections.filter((c) => c.provider === "META_ADS" && c.status !== "REVOKED");
  const named = meta.filter((c) => c.displayName === label);
  return (named.length === 1 ? named[0] : meta.length === 1 ? meta[0] : undefined)?.accountId;
}

/** The cause SyncedAt says for a source, with how to fix it; undefined: none, or not one this version knows. */
export const shownCause = ({ lastResult, disconnected }: DataSourceDto) => (lastResult?.reason && !disconnected && knownProblem(lastResult.cause) ? lastResult.cause : undefined);

/** A queued run due within this long reads "starts in a moment" rather than a time. */
const SOON_MS = 30_000;

/**
 * What SyncedAt says, as text: the state's kind and its line, and in the idle state the last run's span
 * ("last sync 12:04 – 12:06"; null before any run ended). Times are the brand's (`zones`), the viewer's beside them.
 * Pure, so it can be checked without rendering.
 */
export function syncStatus(run: DataSyncRun, last: DataSyncResult | null, zones: Zones, now = Date.now()): { kind: "running" | "queued" | "idle"; text: string; lastSync: string | null } {
  if (run?.state === "running") return { kind: "running", text: `Syncing…${run.since ? ` started ${clockIn(run.since, zones, now)}` : ""}`, lastSync: null };
  if (run?.state === "queued") {
    const soon = !run.since || Date.parse(run.since) <= now + SOON_MS;
    return { kind: "queued", text: `Sync queued, ${soon ? "starts in a moment" : `starts ${clockIn(run.since!, zones, now)}`}`, lastSync: null };
  }
  return {
    kind: "idle",
    text: last?.okAt ? `Updated ${timeAgo(last.okAt, now)}` : "Not synced yet",
    lastSync: last?.at ? `last sync ${runSpan(last.startedAt, last.at, zones, now)}` : null,
  };
}

/**
 * The run ends useReloadWhenSynced reacts to, one per source: its lastResult.at, except while a history (backfill)
 * run is queued or running, when the source keeps the value it had (`before`). So a chain of ~50 history windows
 * reloads the numbers once, when it ends, not after every window. Pure, so it can be checked without rendering.
 */
export function syncedKeys(sources: (DataSourceDto | undefined)[], before: string[]): string[] {
  return sources.map((s, i) => (s?.sync?.backfill ? (before[i] ?? s.lastResult?.at ?? "") : (s?.lastResult?.at ?? "")));
}

/**
 * Reloads a tab's numbers when one of its sources finishes a run (its lastResult.at moves), not on the first render,
 * and not after each window of a history being read (syncedKeys). useLoad keeps the old numbers on screen while the
 * new ones load, so nothing flashes.
 */
export function useReloadWhenSynced(sources: (DataSourceDto | undefined)[], reload: () => void) {
  const state = sources.map((s) => `${s?.lastResult?.at ?? ""}~${s?.sync?.backfill ? 1 : 0}`).join("|");
  const latest = useRef(sources);
  const seen = useRef<string[] | null>(null);
  useEffect(() => {
    latest.current = sources;
  });
  useEffect(() => {
    const keys = syncedKeys(latest.current, seen.current ?? []);
    const first = seen.current === null;
    const changed = !first && keys.join("|") !== seen.current!.join("|");
    seen.current = keys;
    if (changed) reload();
  }, [state, reload]);
}

/**
 * A source's sync state and Sync now. Three states, from the server (`source.sync` comes from the job table):
 * - running: "Syncing… started 12:04", the button off;
 * - queued: "Sync queued, starts 12:05" (Sync now, or a run that stopped partway carrying on), the button off;
 * - idle: "Updated 3 h ago" from the last success, and when the last run started and ended.
 * While queued or running, PerformanceTabs reads the sources again every 5 s (every minute while only history
 * windows run, pollEvery); when the run ends, "Sync finished"
 * is announced here and the tab reloads its numbers (useReloadWhenSynced). Sync now queues a job (POST …/sync):
 * `queued: false` = synced in the last 5 minutes or already queued; 429 = 3 presses this hour (the server says so).
 * `name` tells several sources of one kind apart (two ad accounts). The reason's text is the server's fixed one
 * (`lastResult.error`, shared DATA_SYNC_ERRORS); `reason` only picks the tone and the Connections link. A known cause
 * (`lastResult.cause`) is said by FixProblem instead, with how to fix it, also while the failed sync waits to be tried
 * again; not for an account that was disconnected, which has nothing to fix or sync: that one gets the reason's own
 * sentence, never its old cause's (which `error` holds). `base`: the brand's API path, for
 * its time zone. `canManage`: integrations.manage.
 */
/** `neverSynced`: what an idle source that has never synced says instead of "Not synced yet" (the Ads tab's first sync). */
export function SyncedAt({ base, source, syncUrl, name, canManage, onChanged, neverSynced }: { base: string; source: DataSourceDto; syncUrl: string; name?: string; canManage: boolean; onChanged: () => void; neverSynced?: string }) {
  const { zones } = useBrandTimes(base);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const last = source.lastResult;
  const reason = last?.reason ?? null;
  const run = source.sync ?? null;
  const cause = shownCause(source);

  // Meta's "permission" without a cause may be an unpaid bill, so it doesn't say to reconnect.
  const why = !reason ? null
    : source.disconnected ? DATA_SYNC_ERRORS[reason]
    : source.kind === "META_ADS" && reason === "permission" && !last?.cause ? "Meta refused the last sync, so newer days are missing. Check the ad account in Meta and its connection here."
    : last?.error;
  const line = useRef<HTMLDivElement>(null);

  // A run seen going and now gone: say it finished (the numbers reload through useReloadWhenSynced).
  const wasRunning = useRef(!!run);
  useEffect(() => {
    if (run) wasRunning.current = true;
    else if (wasRunning.current) {
      wasRunning.current = false;
      setNote({ text: reason ? "Sync finished with a problem (below)." : "Sync finished. The numbers are up to date.", error: false });
    }
  }, [run, reason]);

  const sync = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { queued } = await request<{ queued: boolean }>(syncUrl, { method: "POST" });
      if (!queued) setNote({ text: "Synced in the last few minutes, or a sync is already queued.", error: false });
      onChanged(); // picks up the queued run, which starts the polling
    } catch (e) {
      const recently = e instanceof ApiError && e.status === 429;
      setNote({ text: errorMessage(e, "Couldn't start a sync. Try again."), error: !recently });
    } finally {
      setBusy(false);
    }
  };

  const tone = reason === "partial" ? "text-muted-foreground" : "text-warning";
  const label = name ? `${name}: ` : "";
  const shown = syncStatus(run, last, zones);
  const status =
    shown.kind === "idle" ? (
      <span className="text-muted-foreground">
        {label}
        {neverSynced && !last?.okAt ? neverSynced : shown.text}
        {/* Kept together on one line where it fits; on a phone it wraps inside the card. */}
        {shown.lastSync ? <> · <span className="inline-block max-w-full">{shown.lastSync}</span></> : null}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
        {shown.kind === "running" ? (
          <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin text-primary" />
        ) : (
          <Clock aria-hidden="true" className="status-pulse size-4 rounded-full text-primary" />
        )}
        {label}
        {shown.text}
      </span>
    );

  return (
    <div ref={line} tabIndex={-1} className="flex flex-col gap-1 text-sm focus:outline-none">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {/* One live region for the state, so a screen reader hears "Syncing…" and the finish without polling noise. */}
        <span role="status" aria-live="polite">{status}</span>
        <Button size="sm" variant="outline" className="print:hidden" disabled={busy || !!run} onClick={() => void sync()}>
          {/* Turns while a sync is under way, slower while it only waits. */}
          <RefreshCw aria-hidden="true" className={cn((busy || run) && "motion-safe:animate-spin", run && run.state !== "running" && "[animation-duration:2.5s]!")} />
          {busy ? "Starting…" : run?.state === "running" ? "Syncing…" : run ? "Queued" : "Sync now"}
        </Button>
      </div>
      {cause ? (
        <FixProblem
          cause={cause}
          provider={SYNC_PROVIDER[source.kind]}
          canManage={canManage}
          asOf={clockIn(last!.at, zones, Date.now())}
          account={source.label}
          adAccount={() => adAccountOf(base, source.label)}
          pick={PICK[source.kind]}
          syncing={busy || !!run}
          onSync={() => void sync()}
          onGone={() => line.current?.focus()}
          className={tone}
        />
      ) : why && !run ? (
        <p className={tone}>
          {why}{" "}
          {reason === "reconnect" || reason === "permission" ? (
            <Link href="/connections" className="font-medium underline underline-offset-2 print:hidden">
              Open Connections
            </Link>
          ) : null}
        </p>
      ) : null}
      {note ? (
        <p role={note.error ? "alert" : "status"} className={note.error ? "text-xs text-destructive print:hidden" : "text-xs text-muted-foreground print:hidden"}>
          {note.text}
        </p>
      ) : null}
    </div>
  );
}

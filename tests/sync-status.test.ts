import { describe, expect, it } from "vitest";
import { syncedKeys, syncStatus } from "@/components/data/synced-at";
import { pollEvery } from "@/components/performance/performance-tabs";
import { historyNote } from "@/components/performance/sales-tab";
import { timeAgo } from "@/lib/time";
import { bothTimes, yourTime } from "@/lib/zoned-time";
import type { DataSourceDto, DataSyncResult } from "@/shared";

// Times are built with the same helpers and `now`, so the strings hold in any locale and time zone. The brand sits in
// Kolkata, the viewer in London: their clocks differ by 5:30, so the viewer's time shows beside the brand's.
const now = Date.parse("2026-11-25T12:00:00Z");
const Z = { brand: "Asia/Kolkata", viewer: "Europe/London" };
const at = (iso: string) => bothTimes(iso, Z, "clock", { now: new Date(now) });
const brandOnly = (iso: string) => bothTimes(iso, { brand: Z.brand, viewer: Z.brand }, "clock", { now: new Date(now) });
const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();
const last = (extra: Partial<DataSyncResult> = {}): DataSyncResult => ({ at: iso(-60_000), startedAt: iso(-180_000), okAt: iso(-60_000), reason: null, count: 3, error: null, ...extra });

describe("syncStatus", () => {
  it("running: when it started, if known", () => {
    expect(syncStatus({ state: "running", since: iso(-30_000), backfill: false }, last(), Z, now)).toEqual({ kind: "running", text: `Syncing… started ${at(iso(-30_000))}`, lastSync: null });
    expect(syncStatus({ state: "running", since: null, backfill: false }, null, Z, now)).toEqual({ kind: "running", text: "Syncing…", lastSync: null });
  });

  it("queued: 'in a moment' up to 30 s out (or with no time), the time beyond", () => {
    expect(syncStatus({ state: "queued", since: iso(30_000), backfill: false }, null, Z, now).text).toBe("Sync queued, starts in a moment");
    expect(syncStatus({ state: "queued", since: null, backfill: false }, null, Z, now).text).toBe("Sync queued, starts in a moment");
    expect(syncStatus({ state: "queued", since: iso(31_000), backfill: false }, null, Z, now)).toEqual({ kind: "queued", text: `Sync queued, starts ${at(iso(31_000))}`, lastSync: null });
  });

  it("idle: the last success, and the last run's start and end (only the end on runs from before starts were kept)", () => {
    expect(syncStatus(null, last(), Z, now)).toEqual({
      kind: "idle", text: `Updated ${timeAgo(iso(-60_000), now)}`, lastSync: `last sync ${brandOnly(iso(-180_000))} – ${brandOnly(iso(-60_000))} (${yourTime(iso(-180_000), Z)!.replace(" your time", "")} – ${yourTime(iso(-60_000), Z)})`,
    });
    expect(syncStatus(null, last({ startedAt: null }), Z, now).lastSync).toBe(`last sync ended ${at(iso(-60_000))}`);
  });

  it("brand's clock first: 12:00Z reads 17:30 for a Kolkata brand, London's 12:00 beside it", () => {
    expect(syncStatus({ state: "running", since: iso(0), backfill: false }, null, Z, now).text).toMatch(/^Syncing… started 17:30 \(12:00 your time\)$/);
    expect(syncStatus(null, last({ startedAt: iso(-60_000), at: iso(0) }), Z, now).lastSync).toMatch(/^last sync 17:29 – 17:30 \(11:59 – 12:00 your time\)$/);
    // Same clocks: once, no bracket.
    expect(syncStatus({ state: "running", since: iso(0), backfill: false }, null, { brand: Z.brand, viewer: Z.brand }, now).text).toBe("Syncing… started 17:30");
  });

  it("idle with no success yet: 'Not synced yet', with the failed run if there was one", () => {
    expect(syncStatus(null, null, Z, now)).toEqual({ kind: "idle", text: "Not synced yet", lastSync: null });
    expect(syncStatus(null, last({ okAt: null, reason: "failed" }), Z, now).text).toBe("Not synced yet");
  });
});

describe("history (backfill) runs", () => {
  const src = (at: string, sync: DataSourceDto["sync"]): DataSourceDto => ({
    id: "s1", kind: "SHOPIFY_ORDERS", status: "ACTIVE", lastResult: last({ at }), sync, syncedThrough: null, reportsInZone: null,
  });
  const run = (backfill: boolean): DataSourceDto["sync"] => ({ state: "queued", since: null, backfill });

  it("backfill-only runs poll at 60 s; any other run brings 5 s back; none, no poll", () => {
    expect(pollEvery([src("a", run(true))])).toBe(60_000);
    expect(pollEvery([src("a", run(true)), src("b", run(false))])).toBe(5_000);
    expect(pollEvery([src("a", null)])).toBeNull();
  });

  it("numbers reload once when the chain ends, not after each window", () => {
    let keys = syncedKeys([src("t0", null)], []);
    expect(keys).toEqual(["t0"]);
    const seen = [keys.join("|")];
    for (const at of ["t1", "t2", "t3"]) {
      keys = syncedKeys([src(at, run(true))], keys);
      seen.push(keys.join("|"));
    }
    keys = syncedKeys([src("t4", null)], keys);
    seen.push(keys.join("|"));
    // Changes only once: at the end of the chain.
    expect(seen).toEqual(["t0", "t0", "t0", "t0", "t4"]);
  });
});

describe("Sales tab history note", () => {
  const src = (history: DataSourceDto["history"]): DataSourceDto => ({
    id: "s1", kind: "SHOPIFY_ORDERS", status: "ACTIVE", lastResult: null, sync: null, syncedThrough: null, reportsInZone: null, history,
  });
  it("mid-chain, not approved yet, and done", () => {
    expect(historyNote(src({ allOrders: true, visibleSince: null, through: "2025-05-01", loading: true }))).toMatch(/^Loading older orders: through /);
    expect(historyNote(src({ allOrders: true, visibleSince: null, through: null, loading: true }))).toBe("Loading older orders");
    expect(historyNote(src({ allOrders: false, visibleSince: "2026-09-25T00:00:00Z", through: null, loading: false }))).toMatch(/^Orders from .+ on \(Shopify hasn't approved older orders yet\)$/);
    expect(historyNote(src({ allOrders: true, visibleSince: null, through: null, loading: false }))).toBeNull();
    expect(historyNote(src(null))).toBeNull();
  });
});

describe("dayTime and clockTime are 24-hour in any locale", () => {
  it("a 14:30 reads 14:30, never 02:30 PM", async () => {
    const { dayTime, clockTime } = await import("@/lib/time");
    const at = new Date(2026, 11, 11, 14, 30).toISOString();
    expect(dayTime(at)).toMatch(/14:30/);
    expect(dayTime(at)).not.toMatch(/PM/i);
    expect(clockTime(at, new Date(2026, 11, 11, 16).getTime())).toMatch(/^14:30$/);
  });
});

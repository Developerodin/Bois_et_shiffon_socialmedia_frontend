import { rangeQuery } from "@/lib/data-api";
import { knownProblem } from "@/lib/known-problem";
import { timeAgo } from "@/lib/time";
import { AD_PLATFORM_OF, AD_PLATFORMS, AD_SOURCE_KINDS, type AdBudgetPlatform, type AdsSummaryDto, type DataSourceDto, type DataSyncReason, type SalesCurrency, type SalesSummaryDto } from "@/shared";

/**
 * The Overview's performance figures, decided without rendering. Each source is in one of four states, and only the
 * last two draw numbers, so nothing reads as a zero that isn't one:
 * - none: no source of that kind (or only switched-off ones): "not connected / not turned on";
 * - waiting: no successful sync yet: the sync's own words, no figures;
 * - empty: synced, but nothing in the range;
 * - numbers: one entry per currency that had something in the range (never added across currencies).
 * `status` says how fresh the figures are, or why the last run didn't finish.
 */
export type SourceState<T> =
  | { kind: "none" }
  | { kind: "waiting"; text: string }
  | { kind: "empty"; status: string }
  | { kind: "numbers"; status: string; items: T[] };

export type AdsFigure = { currency: string; spend: string; roas: number | null };
export type SalesFigure = Pick<SalesCurrency, "currency" | "netExVat" | "exVatFrom" | "exVatMissing"> & { orders: number };

/** Ad money is never converted or added across currencies; the Ads tab and the Overview both say so. */
export const ADS_CURRENCY_NOTE = "In the ad account's currency";

/** Return on ad spend as "3.20×"; "—" when nothing was spent. */
export const roas = (v: number | null | undefined) => (v == null ? "—" : `${v.toFixed(2)}×`);

const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Net sales without VAT: orders read before the VAT split existed have no shipping tax stored, so the figure may start
 * later than the range (exVatFrom), and orders whose VAT couldn't be read are left out and counted. Those two notes,
 * for the Sales headline and the Overview's sales figure.
 */
export function exVatNotes(c: Pick<SalesCurrency, "exVatFrom" | "exVatMissing">): string[] {
  return [
    c.exVatFrom ? `Excl. VAT from ${DAY.format(new Date(`${c.exVatFrom}T00:00:00Z`))}` : null,
    c.exVatMissing ? `${c.exVatMissing.toLocaleString()} ${c.exVatMissing === 1 ? "order" : "orders"} left out (their VAT couldn't be read)` : null,
  ].filter((n): n is string => !!n);
}

/** A source that is on and has synced at least once: only then are its figures worth asking for. */
export const isSynced = (s: DataSourceDto) => s.status !== "OFF" && !!s.lastResult?.okAt;

/** A failed or partial last run, in a few words (the full text stays on the tab, from DATA_SYNC_ERRORS). */
const REASON: Record<DataSyncReason, string> = {
  reconnect: "Needs reconnecting",
  permission: "Needs reconnecting",
  failed: "Last sync failed",
  partial: "Some days still loading",
  rate_limited: "Some days still loading",
};

/**
 * A run's problem in a few words; null when it had none. A known cause can say more than the reason: a "permission" stop
 * may be an unpaid bill, which reconnecting doesn't mend, or our own fault. A disconnected account's old one says nothing.
 */
function problemWords({ lastResult, disconnected }: DataSourceDto): string | null {
  const reason = lastResult?.reason;
  if (!reason) return null;
  const known = disconnected ? undefined : knownProblem(lastResult.cause);
  if (known?.steps.length) return known.buttons.some((b) => b === "reconnect" || b === "connections") ? "Needs reconnecting" : "Needs attention";
  return known && (reason === "reconnect" || reason === "permission") ? REASON.failed : REASON[reason];
}

const live = (sources: DataSourceDto[]) => sources.filter((s) => s.status !== "OFF");

/** The waiting line for sources that never synced: running or queued says so, else "Not synced yet". */
function waitingText(sources: DataSourceDto[]): string {
  if (sources.some((s) => s.sync?.state === "running")) return "Syncing for the first time";
  if (sources.some((s) => s.sync)) return "First sync queued";
  return "Not synced yet";
}

/**
 * How fresh the synced sources are: the oldest success ("Updated 3 h ago"); a run's problem (`lastResult.reason`, the
 * worst wins) or accounts not synced yet are added after it.
 */
function statusLine(synced: DataSourceDto[], notSynced: number, now: number): string {
  const oldest = synced.map((s) => s.lastResult!.okAt!).sort()[0];
  const parts = [`Updated ${timeAgo(oldest, now)}`];
  const problems = synced.map(problemWords);
  const worst = ["Needs reconnecting", "Needs attention", REASON.failed, REASON.partial].find((w) => problems.includes(w));
  if (worst) parts.push(worst);
  if (notSynced) parts.push(`${notSynced} ${notSynced === 1 ? "account" : "accounts"} not synced yet`);
  return parts.join(" · ");
}

function stateOf<T>(sources: DataSourceDto[], items: T[] | null, now: number): SourceState<T> {
  const on = live(sources);
  if (!on.length) return { kind: "none" };
  const synced = on.filter(isSynced);
  if (!synced.length || !items) return { kind: "waiting", text: waitingText(on) };
  const status = statusLine(synced, on.length - synced.length, now);
  return items.length ? { kind: "numbers", status, items } : { kind: "empty", status };
}

/** Every ad account the Overview's tile sums (Meta and Google Ads; the server lists Google's only while it is on). */
export const adSourcesOf = (sources: DataSourceDto[]) => sources.filter((s) => (AD_SOURCE_KINDS as readonly string[]).includes(s.kind));

/** The last day every one of these ad accounts has synced, where their ranges end (null: none has yet). One without a day read doesn't count. */
export const adsThrough = (sources: DataSourceDto[]) => sources.flatMap((s) => (s.status !== "OFF" && s.syncedThrough ? [s.syncedThrough] : [])).sort()[0] ?? null;

/**
 * Its last run failed, or its login is gone, and none is running: nothing is being read. A run that stopped partway
 * (partial, rate limited) goes on by itself, so it still counts as being read.
 */
const stopped = ({ sync, disconnected, lastResult }: DataSourceDto) =>
  sync?.state !== "running" && (!!disconnected || ["reconnect", "permission", "failed"].includes(lastResult?.reason ?? ""));

/**
 * What the Overview's ad figures count, as Meta and Google Ads are added up there: the days to the last one both have.
 * An account in its first sync (read oldest first, so months back for a while) is left out beside one read in full, and
 * `note` says so: still being read, or not read in full when that sync has stopped. A disconnected account's sync has stopped for good: its last day only decides when there is no other.
 * `platform`: the only one to ask for; null for all.
 */
export function adsCounted(sources: DataSourceDto[]): { through: string | null; platform: AdBudgetPlatform | null; note: string | null } {
  const on = live(sources);
  const reading = on.filter((s) => s.firstSync || !s.syncedThrough);
  const full = on.filter((s) => !reading.includes(s));
  const platforms = (list: DataSourceDto[]) => [...new Set(list.map((s) => AD_PLATFORM_OF[s.kind as keyof typeof AD_PLATFORM_OF]))];
  const left = platforms(reading).filter((p) => !platforms(full).includes(p));
  const going = platforms(reading.filter((s) => !stopped(s)));
  const uncounted = full.length ? ", so it isn't counted yet" : "";
  const say = (list: AdBudgetPlatform[], one: string, many: string) =>
    list.length ? [`${list.map((p) => AD_PLATFORMS[p].label).join(" and ")} ${list.length > 1 ? many : one}${uncounted}`] : [];
  const counted = full.length ? full : reading;
  return {
    through: adsThrough(counted.filter((s) => !s.disconnected)) ?? adsThrough(counted),
    platform: full.length && left.length ? platforms(full)[0] : null,
    note: [
      ...say(left.filter((p) => going.includes(p)), "is still being read", "are still being read"),
      ...say(left.filter((p) => !going.includes(p)), "hasn't been read in full", "haven't been read in full"),
    ].join(" · ") || null,
  };
}

/** The report views those figures come from: one per platform with an ad account in use; Meta's, to choose one, with none. */
export function adLinks(sources: DataSourceDto[]): { label: string; tab: "ads" | "google-ads" }[] {
  const on = (kind: DataSourceDto["kind"]) => sources.some((s) => s.kind === kind && s.status !== "OFF");
  const google = on("GOOGLE_ADS") ? [{ label: "Google Ads", tab: "google-ads" as const }] : [];
  return on("META_ADS") || !google.length ? [{ label: "Meta Ads", tab: "ads" }, ...google] : google;
}

/** The Overview's link to an ad view, on the same days: the Performance report. */
export const adsHref = (tab: "ads" | "google-ads", from: string, to: string) => `/ads?tab=${tab}&${rangeQuery(from, to)}`;

/** Ads (Meta and Google together): spend and ROAS per currency; a currency with no spend in the range is left out. */
export function adsView(sources: DataSourceDto[], summary: AdsSummaryDto | null, now = Date.now()): SourceState<AdsFigure> {
  const items = summary?.totals.filter((t) => Number(t.spend) > 0).map((t) => ({ currency: t.currency, spend: t.spend, roas: t.roas })) ?? null;
  return stateOf(sources, items, now);
}

/**
 * Shopify sales: net sales without VAT and orders per currency. A currency the summary lists only because the previous
 * period had orders (no orders in the range) is left out, so "no orders" never draws as 0.
 */
export function salesView(source: DataSourceDto | undefined, summary: SalesSummaryDto | null, now = Date.now()): SourceState<SalesFigure> {
  const items =
    summary?.currencies
      .filter((c) => c.totals.orders > 0)
      .map((c) => ({ currency: c.currency, netExVat: c.netExVat, exVatFrom: c.exVatFrom, exVatMissing: c.exVatMissing, orders: c.totals.orders })) ?? null;
  return stateOf(source ? [source] : [], items, now);
}

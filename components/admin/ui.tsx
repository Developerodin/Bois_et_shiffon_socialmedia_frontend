import Link from "next/link";
import { SegmentedLinks } from "@/components/admin/segmented-links";
export { Table } from "@/components/ui/responsive-table";
import { planName } from "@/lib/plan-name";
import { cn } from "@/lib/utils";

/** Small building blocks for the platform admin console (app/(console)/admin), for server and client components. */

export type Fx = { rate: number } | null;
/** The USD to INR rate an admin API response carries, as the money cells take it. */
export const fxOf = (usdInr: number | null): Fx => (usdInr ? { rate: usdInr } : null);

const DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
export const when = (d: Date | string | null | undefined) => (d ? `${DATE.format(new Date(d))} UTC` : "–");

const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "21 Oct", or "21 Oct 2025" outside the current year. */
export const day = (d: Date | string) => (new Date(d).getUTCFullYear() === new Date().getUTCFullYear() ? DAY_MONTH : DAY_MONTH_YEAR).format(new Date(d));

/** "just now", "12 min ago", "3 h ago", "yesterday", "4 days ago", then the date. The exact time is on hover. */
export function Ago({ at }: { at: Date | string | null | undefined }) {
  if (!at) return <Empty />;
  const d = new Date(at);
  const min = Math.round((Date.now() - +d) / 60_000);
  const text = min < 2 ? "just now" : min < 60 ? `${min} min ago` : min < 60 * 24 ? `${Math.round(min / 60)} h ago` : min < 60 * 48 ? "yesterday" : min < 60 * 24 * 14 ? `${Math.round(min / 1440)} days ago` : day(d);
  return (
    <time dateTime={d.toISOString()} title={when(d)} className="whitespace-nowrap">
      {text}
    </time>
  );
}

/** An empty cell: a quiet dash, read out as "none". */
export const Empty = () => (
  <span className="text-muted-foreground" aria-label="none">
    -
  </span>
);

/** A plan by name; null: no active plan. `unlimited`: a workspace that is never charged and needs none. */
export const PlanName = ({ id, unlimited }: { id: string | null; unlimited?: boolean }) => (id ? <span>{planName(id)}</span> : unlimited ? <span>Unlimited</span> : <span className="text-muted-foreground">No plan</span>);

/** An account's status in words: the one an admin turned off reads "suspended", as the action that does it. */
export const accountStatus = (status: string) => (status === "DISABLED" ? "suspended" : status.toLowerCase());

/** Dollars, with rupees in small type underneath; zero is an empty cell. */
export function Money({ usd, fx, share }: { usd: number; fx: Fx; share?: number }) {
  if (usd < 0.00005) return <Empty />;
  return (
    <span className="inline-flex flex-col items-end">
      <span className="tabular-nums">${usd.toFixed(usd >= 100 ? 0 : usd >= 1 ? 2 : 4)}</span>
      {fx ? <span className="text-xs tabular-nums text-muted-foreground">₹{(usd * fx.rate).toFixed(usd * fx.rate >= 100 ? 0 : 2)}</span> : null}
      {share !== undefined ? (
        <span className="mt-1.5 h-1 w-20 overflow-hidden rounded-full bg-muted" title={`${Math.round(share * 100)}% of customer spend`}>
          <span className="grow-x block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, share * 100)}%` }} />
        </span>
      ) : null}
    </span>
  );
}

export function Stat({ label, value, hint, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; href?: string }) {
  const body = (
    <>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </>
  );
  const box = "block rounded-card border border-card-line bg-card px-5 py-4";
  return href ? (
    <Link href={href} className={cn(box, "transition-colors hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** The flat (no card) section used only in the admin console; elsewhere use PageSection. */
export function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 flex flex-col gap-3">
      <div>
        <h2 id={`${id}-h`} className="font-display text-lg font-medium">
          {title}
        </h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A URL for this page with some query values changed (empty removes one; changing a filter resets the page). */
export function withQuery(path: string, current: Record<string, string | undefined>, change: Record<string, string | undefined>) {
  const next = new URLSearchParams();
  const merged = { ...current, ...("page" in change ? {} : { page: undefined }), ...change };
  for (const [k, v] of Object.entries(merged)) if (v) next.set(k, v);
  const s = next.toString();
  return s ? `${path}?${s}` : path;
}

/** A row of mutually exclusive filter links (one is current). Plain links: every view has its own URL. */
export function Segmented({ label, options, value, href }: { label: string; options: { value: string; label: string }[]; value: string; href: (value: string) => string }) {
  // Links worked out here on the server; the sliding pill is the browser's part.
  return <SegmentedLinks label={label} value={value} options={options.map((o) => ({ value: o.value, label: o.label, href: href(o.value) }))} />;
}

/** Search as a plain GET form: works without JavaScript, and the result has its own URL. */
export function SearchBox({ placeholder, value, hidden = {} }: { placeholder: string; value?: string; hidden?: Record<string, string | undefined> }) {
  return (
    <form role="search" className="flex items-center gap-2">
      {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label className="sr-only" htmlFor="admin-search">
        {placeholder}
      </label>
      <input
        id="admin-search"
        name="q"
        type="search"
        defaultValue={value}
        placeholder={placeholder}
        className="h-9 w-64 max-w-full rounded-control border border-control bg-card px-4 text-sm pointer-coarse:min-h-11 placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </form>
  );
}

/** The small outlined button used for pager links and filter buttons. */
export const pillButton = "rounded-control border border-control bg-card px-3 py-1.5 pointer-coarse:py-3.5 text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Keyset paging for newest-first logs (`?before=` the last row shown): back to the newest, or on to older rows. */
export function CursorPager({ newest, older }: { newest?: string; older?: string }) {
  if (!newest && !older) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
      {newest ? <a className={pillButton} href={newest}>Newest</a> : <span />}
      {older ? <a className={pillButton} href={older}>Older</a> : <span />}
    </nav>
  );
}

/** The period switch (Spend, Activity, Logs): `?days=` 7, 30 (the default, left out of the URL), 90 or all. The API reads the same query. */
export { PERIODS, period } from "@/shared";

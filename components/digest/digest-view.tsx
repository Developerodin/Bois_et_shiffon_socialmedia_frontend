import { Mail } from "lucide-react";
import { DIGEST_CARD, DIGEST_SECTIONS } from "@/components/digest/digest-skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { AD_PLATFORMS, purchasesShown, type DigestAds, type DigestDto, type DigestSales, type DigestSection } from "@/shared";

const n = (v: number) => v.toLocaleString("en-GB");
const pct = (v: number | null) => (v === null ? "–" : `${(v * 100).toFixed(1)}%`);
const NO_DATA = <p className="text-sm text-muted-foreground">No data yet</p>;

const TITLES: Record<DigestSection["kind"], string> = { content: "Posts", tasks: "Tasks", seo: "Search", posts: "Top posts", sales: "Sales", ads: "Ads" };

/** Label and value pairs; a third item is the week before, shown "was X" after the value as on the Ads tab. */
function Figures({ items }: { items: ([string, string] | [string, string, string])[] }) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      {items.map(([label, value, was]) => (
        <div key={label} className="flex gap-1.5">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium tabular-nums">
            {value}
            {was !== undefined ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">was {was}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const DAY_YEAR = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** The one line saying why the week before (`before`: the days before, for part of a week) isn't compared (owner 2026-12-08). */
const daysBefore = (days: number) => (days === 1 ? "day before" : `${days} days before`);
const noComparison = (why: string, before = "week before") => <p className="mt-1 text-xs text-muted-foreground">No comparison with the {before}: {why}.</p>;

/** One section's figures. Money stays per currency; a source never synced says "No data yet", never 0. */
function SectionBody({ s }: { s: DigestSection }) {
  switch (s.kind) {
    case "content":
      return <Figures items={[["Published", n(s.published)], ["Scheduled", n(s.scheduled)], ["Waiting for approval", n(s.awaitingApproval)]]} />;
    case "tasks":
      return (
        <>
          <Figures items={[["Done", n(s.done)], ["Open", n(s.open)], ["Overdue", n(s.overdue)]]} />
          {s.overdueTasks.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm">
              {s.overdueTasks.map((t) => (
                <li key={t.id}>{t.title}</li>
              ))}
            </ul>
          )}
        </>
      );
    case "seo":
      return (
        <>
          {s.data ? (
            <>
              {/* "was" only on digests that know their week before is covered (older ones may predate the data). */}
              {(() => {
                const p = s.data.previousCovered && s.data.previous ? s.data.previous : null;
                const t = s.data.totals;
                return <Figures items={[["Clicks", n(t.clicks), ...(p ? [n(p.clicks)] : [])], ["Impressions", n(t.impressions), ...(p ? [n(p.impressions)] : [])], ["CTR", pct(t.ctr), ...(p ? [pct(p.ctr)] : [])]] as [string, string, string][]} />;
              })()}
              {s.data.previousCovered === false
                ? noComparison(`Search Console data starts ${DAY_YEAR.format(new Date(`${s.data.dataFrom ?? s.data.range.from}T00:00:00Z`))}`)
                : null}
              <p className="mt-1 text-xs text-muted-foreground">
                Google&apos;s days {s.data.range.from} to {s.data.range.to} (Search Console runs 2–3 days behind)
              </p>
            </>
          ) : (
            NO_DATA
          )}
          {/* Paths cleaned on the server; shown as text. Absent on digests built before declines. */}
          {s.declines?.count ? (
            <p className="mt-2 text-sm">
              {n(s.declines.count)} {s.declines.count === 1 ? "page" : "pages"} losing search traffic{s.declines.pages.length ? `: ${s.declines.pages.join(", ")}` : ""}
            </p>
          ) : null}
        </>
      );
    case "posts":
      return s.top.length ? (
        <ul className="text-sm">
          {s.top.map((p, i) => (
            <li key={i}>
              {p.title ?? "Untitled"} <span className="text-muted-foreground">({p.reach === null ? "reach not read yet" : `${n(p.reach)} reach`})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No posts published this week</p>
      );
    case "sales":
      if (!s.data) return NO_DATA;
      return s.data.length ? <Figures items={s.data.map(salesFigure)} /> : <p className="text-sm text-muted-foreground">No orders this week</p>;
    case "ads":
      // Without a Google Ads block (and on digests built before it): Meta's one block, unlabelled, as before.
      return (
        <>
          {s.google === undefined ? (
            <AdsBlock rows={s.data} through={s.through?.META} was={s.was?.META} days={s.previousDays?.META} />
          ) : (
            <>
              {s.hasMeta === false ? null : <AdsBlock label={AD_PLATFORMS.META.label} rows={s.data} through={s.through?.META} was={s.was?.META} days={s.previousDays?.META} />}
              <AdsBlock label={AD_PLATFORMS.GOOGLE.label} rows={s.google} through={s.through?.GOOGLE} was={s.was?.GOOGLE} days={s.previousDays?.GOOGLE} />
            </>
          )}
          <AdAlerts alerts={s.alerts ?? []} more={s.moreAlerts ?? 0} />
        </>
      );
  }
}

const THROUGH = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * One platform's week, per currency (never added across platforms or currencies). `through`: the platform is synced
 * only to that day of the week, said under its figures (owner N5), with the `days` before it they are compared with.
 */
function AdsBlock({ label, rows, through, was, days }: { label?: string; rows: DigestAds[] | null; through?: string; was?: DigestAds[] | null; days?: number }) {
  // No rows with a `through` day: the platform's sync stopped before the week (review D1), never "No spend".
  if (!rows && through) {
    const stalled = <p className="text-sm text-muted-foreground">No data for this week yet (synced through {THROUGH.format(new Date(`${through}T00:00:00Z`))})</p>;
    return label ? (
      <div className="mt-2 first:mt-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {stalled}
      </div>
    ) : stalled;
  }
  // `was`: the week before in the same currency ("none" when it had no spend in it); null: not covered, said in a line.
  const before = (currency: string) => (was ? [was.find((w) => w.currency === currency)?.spend ?? "none"] : []);
  const shown = !rows ? NO_DATA : rows.length ? <Figures items={rows.map((c) => [`${c.currency} spent (${n(purchasesShown(c.purchases))} purchases)`, c.spend, ...before(c.currency)] as [string, string, string])} /> : <p className="text-sm text-muted-foreground">No spend this week</p>;
  const figures = rows && was === null ? <>{shown}{noComparison(days && days > 1 ? "they are before the synced ad history" : "it is before the synced ad history", days ? daysBefore(days) : undefined)}</> : shown;
  const body = rows && through ? (
    <>
      {figures}
      <p className="text-xs text-muted-foreground">Synced through {THROUGH.format(new Date(`${through}T00:00:00Z`))}{was && days ? `, so compared with the ${daysBefore(days)}` : ""}.</p>
    </>
  ) : figures;
  if (!label) return body;
  return (
    <div className="mt-2 first:mt-0">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {body}
    </div>
  );
}

/** The ads alerts raised this week (absent on digests built before alerts): server-written text, shown as text. */
function AdAlerts({ alerts, more }: { alerts: { text: string }[]; more: number }) {
  if (!alerts.length) return null;
  return (
    <ul className="mt-2 list-disc pl-5 text-sm">
      {alerts.map((a, i) => (
        <li key={i}>{a.text}</li>
      ))}
      {more > 0 && <li className="text-muted-foreground">{n(more)} more in the Performance report</li>}
    </ul>
  );
}

/** A currency's week: net without VAT when known (none when not); digests built before that change keep their net. */
function salesFigure(c: DigestSales): [string, string] {
  const orders = `${n(c.orders)} orders`;
  if (c.netExVat === undefined) return [`${c.currency} net (${orders})`, c.netSales ?? "—"];
  const missing = c.exVatMissing ? `, ${n(c.exVatMissing)} left out: VAT unreadable` : "";
  return [`${c.currency} net excl. VAT${c.exVatFrom ? ` from ${c.exVatFrom}` : ""} (${orders}${missing})`, c.netExVat ?? "—"];
}

/** The weekly digests as the server sent them (already filtered by what the reader may see now). */
export function DigestView({ digests }: { digests: DigestDto[] }) {
  if (!digests.length)
    return <EmptyState icon={Mail} title="No digest yet" description="Your first digest arrives on Monday: last week for each business you work on, as far as your role can see." />;
  return (
    <div className="flex flex-col gap-8">
      {digests.map((d) => (
        <section key={d.id} aria-labelledby={`digest-${d.id}`} className="flex flex-col gap-3">
          <h2 id={`digest-${d.id}`} className="font-display text-lg font-medium">
            Week of {d.weekStart}
          </h2>
          {d.body.brands.length === 0 && <p className="rounded-card border border-dashed border-border px-5 py-6 text-sm text-muted-foreground">Nothing you can still see in this week.</p>}
          {/* Cards by hand, not PageSection: a brand sits under its week's h2, so its title is an h3 (PageSection's is an h2). */}
          {d.body.brands.map((b) => (
            <article key={b.brandId} className={DIGEST_CARD}>
              <h3 className="flex flex-wrap items-baseline gap-x-2 font-medium break-words">
                {b.brandName}
                <span className="text-xs font-normal text-muted-foreground">
                  {b.week.from} to {b.week.to}
                </span>
              </h3>
              <div className={DIGEST_SECTIONS}>
                {b.sections.map((s) => (
                  <div key={s.kind}>
                    <h4 className="mb-1 text-section text-muted-foreground">{TITLES[s.kind]}</h4>
                    <SectionBody s={s} />
                  </div>
                ))}
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

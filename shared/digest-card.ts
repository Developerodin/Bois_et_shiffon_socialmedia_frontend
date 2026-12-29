import { purchasesShown, type AdBudgetPlatform, type DateRange } from "./data-sources";
import type { DigestAds, DigestAlert, DigestBrand, DigestDeclines, DigestRate, DigestSales, DigestSection } from "./digest";

/**
 * One business's week in words: the one text the digest page (web) and its email (server) both show, so they can't
 * differ. Made only from the sections the reader may see (refilterDigest), so nothing here shows what their role hides.
 * Works on every stored body: what an older digest doesn't hold is left out.
 */
export type DigestFigure = {
  label: string;
  value: string;
  /** How it moved ("Up 155%"), read before `note`. */
  move?: string;
  /** Only where a direction is good or bad (sales, clicks); spend has none. */
  tone?: "good" | "bad";
  note: string;
};
export type DigestMatter = { urgent: boolean; title: string; detail: string; link: { label: string; href: string } };
export type DigestCard = {
  brandId: string;
  brandName: string;
  dates: string;
  figures: DigestFigure[];
  /** What needs attention, most urgent first. */
  matters: DigestMatter[];
  notes: string[];
  /** The week on one line, while it is closed. */
  summary: string;
};

export const NEEDS_ATTENTION = "Needs attention";
export const NOTHING_NEEDS_ATTENTION = "Nothing needs your attention.";

type Ads = Extract<DigestSection, { kind: "ads" }>;
type Amount = { currency: string; value: number };

const n = (v: number) => v.toLocaleString("en-GB");
const count = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;
/** One line: a title with a line break can't start a line of its own in the plain-text email. */
const oneLine = (t: string) => t.replace(/[\s\p{Cc}]+/gu, " ").trim();
/** Whole units, cents only under 10. */
const money = ({ currency, value }: Amount) => {
  const digits = Math.abs(value) < 10 && !Number.isInteger(value) ? 2 : 0;
  return value.toLocaleString("en-GB", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
};
/** Per currency, euros first; nothing at all is €0. Unlike currencies are never added. */
function amounts(rows: { currency: string; amount: string }[]): Amount[] {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + Number(r.amount));
  if (!by.size) return [{ currency: "EUR", value: 0 }];
  return [...by].map(([currency, value]) => ({ currency, value })).sort((a, b) => Number(b.currency === "EUR") - Number(a.currency === "EUR"));
}
const moneyText = (list: Amount[]) => list.map(money).join(" + ");

const date = (day: string) => new Date(`${day}T00:00:00Z`);
const dayText = (day: string, extra: Intl.DateTimeFormatOptions = {}) => date(day).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC", ...extra });
const weekday = (day: string) => dayText(day, { weekday: "long" });
/** "21–27 December", "28 November – 4 December"; with the year when a day isn't in `year`. */
export function digestDates(r: DateRange, year: number): string {
  const other = [r.from, r.to].some((d) => d.slice(0, 4) !== String(year));
  const text = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC", ...(other && { year: "numeric" }) }).formatRange(date(r.from), date(r.to));
  return text.replace(/\s*–\s*/, r.from.slice(0, 7) === r.to.slice(0, 7) ? "–" : " – ");
}

/** `now` against `was`. No percentage from a zero or negative base. `more`: which figure is good (left out: neither is). */
function compared(now: number, was: number, show: (v: number) => string, more?: "good", span = ""): Pick<DigestFigure, "move" | "tone" | "note"> {
  if (was < 0) return { note: `From ${show(was)} ${span || "the week before"}` };
  if (!was) return { note: now ? `None ${span || "the week before"}` : `None ${span || "the week before"} either` };
  const pct = Math.round((now / was - 1) * 100);
  if (!pct) return { note: `About the same as ${show(was)}${span && ` ${span}`}` };
  return { move: `${pct > 0 ? "Up" : "Down"} ${n(Math.abs(pct))}%`, ...(more && { tone: pct > 0 ? "good" : "bad" }), note: `from ${show(was)}${span && ` ${span}`}` };
}
/** The same for money: only between two amounts in one currency. */
function comparedMoney(now: Amount[], was: Amount[], more?: "good", span?: string) {
  const [a, b] = [now[0], was[0]];
  if (now.length > 1 || was.length > 1 || (a.currency !== b.currency && a.value && b.value)) return { note: "No comparison: the two weeks aren't in one currency" };
  return compared(a.value, b.value, (value) => money({ currency: b.currency, value }), more, span);
}
const join = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" · ");

function salesFigure(data: DigestSales[] | null): DigestFigure {
  const label = "Sales, without VAT";
  if (!data) return { label, value: "—", note: "No data yet" };
  // Digests built before the VAT split hold their VAT-included net only.
  const withVat = data.some((c) => c.netExVat === undefined && c.netSales !== undefined);
  const known = data.flatMap((c) => { const amount = c.netExVat ?? c.netSales ?? (c.orders ? null : "0"); return amount === null ? [] : [{ currency: c.currency, amount }]; });
  const orders = data.reduce((sum, c) => sum + c.orders, 0);
  const now = amounts(known);
  const previous = data.flatMap((c) => (c.previous == null ? [] : [{ currency: c.previousCurrency ?? c.currency, amount: c.previous }]));
  const change: Partial<DigestFigure> = !data.length || data.some((c) => c.previous === undefined) ? {}
    : previous.length < data.length || known.length < data.length ? { note: "No comparison: one of the two weeks isn't complete" }
    : comparedMoney(now, amounts(previous), "good");
  return { label: withVat ? "Sales, VAT included" : label, value: known.length || !orders ? moneyText(now) : "—", ...change, note: join([change.note, orders ? count(orders, "order") : "No orders"]) };
}

const NAME = { META: "Meta", GOOGLE: "Google" } as const;
const rowsOf = (s: Ads, p: AdBudgetPlatform) => (p === "META" ? s.data : (s.google ?? null));
/** The platforms the section speaks about: Google only when the brand has it, Meta unless it has only Google. */
const platformsOf = (s: Ads): AdBudgetPlatform[] => [...(s.hasMeta === false ? [] : ["META" as const]), ...(s.google === undefined ? [] : ["GOOGLE" as const])];
const spendOf = (rows: DigestAds[]) => amounts(rows.map((r) => ({ currency: r.currency, amount: r.spend })));
const daysBefore = (days?: number) => (days ? (days === 1 ? "the day before" : `the ${days} days before`) : "the week before");

function spendFigure(s: Ads, p: AdBudgetPlatform): DigestFigure {
  const label = `Ad spend, ${NAME[p]}`;
  const [rows, was, through, days] = [rowsOf(s, p), s.was?.[p], s.through?.[p], s.previousDays?.[p]];
  if (!rows) return { label, value: "—", note: through ? `No data for this week yet (read up to ${dayText(through)})` : "No data yet" };
  const now = spendOf(rows);
  const change = was === undefined ? { note: "" } : was === null ? { note: `No comparison: no ad data for ${daysBefore(days)}` } : comparedMoney(now, spendOf(was), undefined, days ? (was.length ? `in ${daysBefore(days)}` : daysBefore(days)) : undefined);
  const purchases = purchasesShown(rows.reduce((sum, r) => sum + r.purchases, 0));
  return { label, value: moneyText(now), ...change, note: join([change.note, rows.length ? count(purchases, "purchase") : "No spend"]) };
}

/** The figures in one ads alert's text. `amount` and `baseline` are in `currency`. */
export type DigestAlertFacts = { platform: AdBudgetPlatform; day?: string; days?: number; currency?: string; amount?: string; baseline?: string; campaign?: string; percent?: number; month?: string };

/**
 * An alert's figures read back from its line (server/ads/alerts.ts adAlertText): all that digests already stored hold
 * of it, so newer ones are read the same way. A test there keeps the two in step. A line it can't read gives only the
 * platform, and the alert its title without figures.
 */
export function alertFacts(a: Pick<DigestAlert, "kind" | "text">): DigestAlertFacts {
  const platform = a.text.startsWith("Google Ads") ? "GOOGLE" : "META";
  let m: RegExpExecArray | null;
  switch (a.kind) {
    case "SPEND_UP":
      m = /: ([\d.]+) ([A-Z]{3}) on (\d{4}-\d\d-\d\d) vs ([\d.]+) a day the week before$/.exec(a.text);
      return m ? { platform, amount: m[1], currency: m[2], day: m[3], baseline: m[4] } : { platform };
    case "ROAS_DOWN":
      m = /: ([\d.]+) on (\d{4}-\d\d-\d\d) vs ([\d.]+) the week before/.exec(a.text);
      return m ? { platform, amount: m[1], day: m[2], baseline: m[3] } : { platform };
    case "NO_PURCHASES":
      m = /ampaign "(.*)" spent ([\d.]+) ([A-Z]{3}) with no purchases for (\d+) days to (\d{4}-\d\d-\d\d) /.exec(a.text);
      return m ? { platform, campaign: m[1], amount: m[2], currency: m[3], days: Number(m[4]), day: m[5] } : { platform };
    case "OVER_PACE":
      m = /at (\d+)% of the (\w+) budget pace$/.exec(a.text);
      return m ? { platform, percent: Number(m[1]), month: m[2] } : { platform };
    default:
      return { platform };
  }
}

/**
 * The section without its false "ROAS down 100%" alerts (raised until 2026-12-29 on days whose purchases came without
 * an amount). In a digest without the stored days their platform goes to `noValue` instead, as does one whose whole week
 * has purchases and no value; with them (`daily`, on the server only) the count of such days is already there.
 * A 0.00 whose stored day has an amount is a real, very low return and stays; older digests have only the text to go by.
 */
export function withoutFalseRoas(s: Ads): Ads {
  const alerts = (s.alerts ?? []).map((a) => ({ ...a, facts: a.facts ?? alertFacts(a) }));
  const isReal = (f: DigestAlertFacts) => s.daily?.some((r) => r.platform === f.platform && r.day === f.day && Number(r.purchaseValue) > 0 && Number(r.purchaseValue) / Number(r.spend) < 0.005);
  const isFalse = (a: (typeof alerts)[number]) => a.kind === "ROAS_DOWN" && a.facts.amount !== undefined && Number(a.facts.amount) === 0 && !isReal(a.facts);
  const missing = s.daily ? [] : platformsOf(s).filter((p) => {
    const rows = rowsOf(s, p) ?? [];
    return alerts.some((a) => isFalse(a) && a.facts.platform === p) || (rows.some((r) => r.purchases > 0) && rows.every((r) => !Number(r.purchaseValue)));
  });
  const noValue = { ...Object.fromEntries(missing.map((p) => [p, null])), ...s.noValue };
  return { ...s, ...(s.alerts && { alerts: alerts.filter((a) => !isFalse(a)) }), ...(Object.keys(noValue).length ? { noValue } : {}) };
}

/** The first `max` items, then "and N more" of `total`. */
const firstOf = (items: string[], total: number, max: number, sep: string) => {
  const shown = items.slice(0, max);
  const more = total - shown.length;
  return `${shown.join(sep)}${more > 0 ? `${sep === ", " ? " " : sep}and ${n(more)} more` : ""}`;
};

function taskMatter(s: Extract<DigestSection, { kind: "tasks" }>): DigestMatter {
  const titles = new Map<string, number>();
  for (const t of s.overdueTasks) titles.set(oneLine(t.title), (titles.get(oneLine(t.title)) ?? 0) + 1);
  const shown = [...titles].slice(0, 3);
  const counted = shown.some(([, c]) => c > 1);
  const more = s.overdue - shown.reduce((sum, [, c]) => sum + c, 0);
  const names = shown.map(([t, c]) => (counted ? `${t} (${c})` : t)).join(", ");
  return {
    urgent: true,
    title: s.overdue === 1 ? "1 task is overdue" : `${n(s.overdue)} tasks are overdue`,
    // The names left out here are ones the reader can no longer see, or past the first few.
    detail: names && more > 0 ? `${names} and ${n(more)} more` : names || "They were due before this digest was made.",
    link: { label: "Open tasks", href: "/tasks?view=overdue" },
  };
}

function adMatters(s: Ads, week: DateRange): { before: DigestMatter[]; after: DigestMatter[] } {
  const link = (p: AdBudgetPlatform) => ({ label: "Open ads", href: `/ads?tab=${p === "GOOGLE" ? "google-ads" : "ads"}&from=${week.from}&to=${week.to}` });
  const of = (kind: DigestAlert["kind"]) => (s.alerts ?? []).flatMap((a) => (a.kind === kind ? [a.facts ?? alertFacts(a)] : []));
  const amount = (f: DigestAlertFacts, v: string) => money({ currency: f.currency!, value: Number(v) });
  const matter = (title: string, detail: string, p: AdBudgetPlatform): DigestMatter => ({ urgent: false, title, detail, link: link(p) });
  const LOOK = "The Performance report has the figures.";
  const before: DigestMatter[] = [];
  const after: DigestMatter[] = [];

  // A campaign that stopped, sold and stopped again in one week has two alerts: said once, its newest. In overlapping
  // days they are two campaigns with one name.
  const overlap = (a: DigestAlertFacts, b: DigestAlertFacts) => Math.abs(date(a.day!).getTime() - date(b.day!).getTime()) < a.days! * 86_400_000;
  const campaigns: DigestAlertFacts[][] = [];
  for (const f of of("NO_PURCHASES")) {
    const same = f.campaign && campaigns.find((c) => c[0].campaign === f.campaign && c[0].platform === f.platform && !c.some((x) => overlap(x, f)));
    if (same) same.push(f);
    else campaigns.push([f]);
  }
  const idle = campaigns.map((c) => c[0]);
  if (idle.length) {
    const lines = idle.flatMap((f) => (f.campaign && f.amount ? [`${oneLine(f.campaign)}: ${amount(f, f.amount)} in ${f.days} days`] : []));
    before.push(matter(`${count(idle.length, "ad campaign")} spent without a purchase`, lines.length ? firstOf(lines, idle.length, 3, " · ") : LOOK, idle[0].platform));
  }

  const jumps = of("SPEND_UP");
  if (jumps.length) {
    const known = jumps.filter((f) => f.day && f.amount);
    const days = new Set(known.map((f) => f.day!));
    const mixed = new Set(jumps.map((f) => f.platform)).size > 1;
    const usual = (f: DigestAlertFacts) => f.baseline && `the week before was about ${amount(f, f.baseline)} a day`;
    const lines = known.map((f) => `${mixed ? `${NAME[f.platform]}, ` : ""}${days.size > 1 ? `${weekday(f.day!)}: ${amount(f, f.amount!)}` : `${amount(f, f.amount!)} that day`}${usual(f) ? `; ${usual(f)}` : ""}`);
    before.push(matter(days.size === 1 ? `Ad spend jumped on ${weekday([...days][0])}` : days.size ? `Ad spend jumped on ${n(days.size)} days` : "Ad spend jumped", lines.length ? firstOf(lines, jumps.length, 3, " · ") : LOOK, jumps[0].platform));
  }

  // One day alone can be a hiccup (owner 2026-12-29); null: an older digest, how many days isn't known.
  const missing = (Object.entries(s.noValue ?? {}) as [AdBudgetPlatform, { days: number; of: number } | null][]).filter(([, d]) => !d || d.days >= 2);
  if (missing.length) {
    const lines = missing.map(([p, d]) => `${NAME[p]} reported purchases without a sale amount${d ? ` on ${d.days} of ${count(d.of, "day")}` : ""}.`);
    before.push(matter("Return on ads can’t be worked out", `${lines.join(" ")} Check the purchase tracking.`, missing[0][0]));
  }

  const drops = of("ROAS_DOWN");
  if (drops.length) {
    const lines = drops.flatMap((f) => (f.day ? [`${NAME[f.platform]}: ${Number(f.amount) ? f.amount : "less than 0.01"} back for every 1 spent on ${weekday(f.day)}, ${f.baseline} the week before`] : []));
    after.push(matter("Return on ads fell", lines.length ? firstOf(lines, drops.length, 3, " · ") : LOOK, drops[0].platform));
  }
  const fast = of("OVER_PACE");
  if (fast.length) {
    const lines = fast.flatMap((f) => (f.month ? [`${NAME[f.platform]} had spent ${f.percent}% of what the ${f.month} budget allows for by then`] : []));
    after.push(matter("Ad spend is ahead of the budget", lines.length ? firstOf(lines, fast.length, 3, " · ") : LOOK, fast[0].platform));
  }
  if (s.moreAlerts) after.push(matter(`${count(s.moreAlerts, "more ad alert")}`, LOOK, platformsOf(s)[0] ?? "META"));
  return { before, after };
}

function pagesMatters(d: DigestDeclines): DigestMatter[] {
  const link = { label: "See pages", href: "/performance?tab=search" };
  // Without `site` (before 2026-12-29) `count` is alerts, up to two a page and the site's own: only the paths are sure.
  // They hold at most 3 pages, and none when the alert was the whole site's.
  const old = d.site === undefined;
  const count = old ? d.pages.length : d.count;
  const atLeast = old && count === 3 && d.count > 3;
  return [
    ...(d.site || (old && !count) ? [{ urgent: false, title: "The whole website is losing search traffic", detail: "Clicks from Google fell across the whole site.", link }] : []),
    ...(count ? [{
      urgent: false,
      title: count === 1 ? "1 page is losing search traffic" : `${atLeast ? "At least " : ""}${n(count)} pages are losing search traffic`,
      detail: firstOf(d.pages, count, atLeast ? 3 : 2, ", "),
      link,
    }] : []),
  ];
}

const ratesText = (what: string, rates: DigestRate[]) => {
  const text = rates.map((r) => Number(r.perEur).toLocaleString("en-GB", { style: "currency", currency: r.currency, minimumFractionDigits: 0, maximumFractionDigits: 6 }));
  return `${what} converted at ${text.join(" and ")} per euro${new Set(rates.map((r) => r.currency)).size < rates.length ? ", each day at its own rate" : ""}.`;
};
/** The currencies left as they are; why only where the server looked for a rate (`rates`), which an older one didn't. */
const keptText = (what: string, currencies: string[], looked: boolean) => {
  const kept = [...new Set(currencies)].filter((c) => c !== "EUR");
  return kept.length ? `${what} in ${kept.join(" and ")} ${looked ? "stays in it: no single euro rate covers all of these days" : "is not converted to euros"}.` : "";
};

function notesOf(sections: DigestSection[], year: number): string[] {
  const out: string[] = [];
  for (const s of sections) {
    if (s.kind === "tasks" && s.done + s.open) out.push(`${count(s.done, "task")} done in the week, ${n(s.open)} still open.`);
    if (s.kind === "seo" && s.data) {
      const { range, totals: t } = s.data;
      const was = s.data.previousCovered ? s.data.previous : undefined;
      const move = was ? compared(t.impressions, was.impressions, n).move?.toLowerCase() : undefined;
      const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
      out.push(
        `Google figures cover ${digestDates(range, year)}, because Google reports 2–3 days late.`,
        `Your pages were shown ${count(t.impressions, "time")} in search${move ? ` (${move})` : ""}${t.ctr === null ? "" : `, and ${pct(t.ctr)} of those led to a click${was?.ctr != null ? ` (${pct(was.ctr)} the week before)` : ""}`}.`,
      );
    }
    if (s.kind === "posts" && s.top.length) {
      out.push(`Most seen posts: ${s.top.map((p) => `${p.title ? `“${oneLine(p.title)}”` : "Untitled"} (${p.reach === null ? "reach not read yet" : `reached ${n(p.reach)}`})`).join(", ")}.`);
    }
    if (s.kind === "sales" && s.data) {
      const from = s.data.flatMap((c) => (c.netExVat && c.exVatFrom ? [c.exVatFrom] : [])).sort().at(-1);
      const missing = s.data.reduce((sum, c) => sum + (c.exVatMissing ?? 0), 0);
      if (from) out.push(`Sales count from ${dayText(from)}.`);
      if (missing) out.push(`${count(missing, "order is", "orders are")} left out of sales, because the VAT couldn’t be read.`);
      if (s.rates?.length) out.push(ratesText("Sales are", s.rates));
      out.push(keptText("Sales", s.data.map((c) => c.currency), !!s.rates));
    }
    if (s.kind === "ads") {
      for (const p of platformsOf(s)) {
        const through = s.through?.[p];
        if (through && rowsOf(s, p)) out.push(`${NAME[p]} ad figures stop at ${dayText(through)}${s.was?.[p] && s.previousDays?.[p] ? `, so they are compared with ${daysBefore(s.previousDays[p])}` : ""}.`);
      }
      if (s.rates?.length) out.push(ratesText("Ad spend is", s.rates));
      const rows = platformsOf(s).flatMap((p) => rowsOf(s, p) ?? []);
      out.push(keptText("Ad spend", [...rows.map((r) => r.currency), ...(s.alerts ?? []).flatMap((a) => (a.facts ?? alertFacts(a)).currency ?? [])], !!s.rates));
    }
  }
  return out.filter(Boolean);
}

/** `year`: the reader's current one. `older`: not the newest digest, so its week isn't "last week". */
export function digestCard(b: DigestBrand, { year, older = false }: { year: number; older?: boolean }): DigestCard {
  // `rates`: the read (euros.ts) already did it, with the stored days this no longer has.
  const sections = b.sections.map((s) => (s.kind === "ads" && !s.rates ? withoutFalseRoas(s) : s));
  const get = <K extends DigestSection["kind"]>(kind: K) => sections.find((s) => s.kind === kind) as Extract<DigestSection, { kind: K }> | undefined;
  const [content, tasks, seo, sales, ads] = [get("content"), get("tasks"), get("seo"), get("sales"), get("ads")];

  const figures: DigestFigure[] = [];
  const summary: string[] = [];
  if (sales) {
    const f = salesFigure(sales.data);
    figures.push(f);
    if (f.value !== "—") summary.push(`Sales ${f.value}`);
  }
  if (ads) {
    const spends = platformsOf(ads).map((p) => ({ p, f: spendFigure(ads, p) }));
    figures.push(...spends.map((x) => x.f));
    const known = spends.filter((x) => x.f.value !== "—");
    summary.push(...known.map((x) => `${known.length > 1 ? `${NAME[x.p]} ads` : "Ad spend"} ${x.f.value}`));
  }
  if (seo) {
    const d = seo.data;
    const orNone = !d ? { note: "No data yet" }
      : d.previousCovered && d.previous ? compared(d.totals.clicks, d.previous.clicks, n, "good")
      : { note: d.previousCovered === false ? `No comparison: Google data starts ${dayText(d.dataFrom ?? d.range.from, { year: "numeric" })}` : "" };
    figures.push({ label: "Clicks from Google", value: d ? n(d.totals.clicks) : "—", ...orNone });
    if (d) summary.push(count(d.totals.clicks, "click"));
  }
  if (content) {
    figures.push({ label: "Posts published", value: n(content.published), note: content.scheduled ? `${n(content.scheduled)} scheduled` : "None scheduled" });
    if (!summary.length) summary.push(`${count(content.published, "post")} published`);
  }

  const when = older ? "that week" : "last week";
  const ad = ads ? adMatters(ads, b.week) : { before: [], after: [] };
  const matters: DigestMatter[] = [
    ...(content?.awaitingApproval ? [{
      urgent: true,
      title: content.awaitingApproval === 1 ? "1 post is waiting for approval" : `${n(content.awaitingApproval)} posts are waiting for approval`,
      detail: content.published ? `${count(content.published, "post was", "posts were")} published ${when}.` : `No posts were published ${when}.`,
      link: { label: "Review posts", href: "/calendar?cf_status=awaiting&view=list" },
    }] : []),
    ...(tasks?.overdue ? [taskMatter(tasks)] : []),
    ...ad.before,
    ...(seo?.declines ? pagesMatters(seo.declines) : []),
    ...ad.after,
  ];
  return { brandId: b.brandId, brandName: oneLine(b.brandName), dates: digestDates(b.week, year), figures, matters, notes: notesOf(sections, year), summary: join(summary) || "Open to see the week" };
}

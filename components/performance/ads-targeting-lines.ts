import { countryName } from "@/lib/country-name";
import type { AdBudgetPlatform, AdsPlace, AdsPlaces, AdsSignals, AdsTargetingDto, AdsTargetingGroup, AgeSpan } from "@/shared";

/** The answer as the panel holds it: the server's, plus "not_read" when the campaign isn't known to it yet (a 404). */
export type TargetingView = Omit<AdsTargetingDto, "reason"> & { reason?: AdsTargetingDto["reason"] | "not_read" };
export type TargetingLines = { groups: { title: string | null; lines: string[] }[]; footer: string[] };

type Gender = "women" | "men";

/** Spans joined where they touch: [25, 34] + [35, 44] → "25–44"; [65, null] → "65+". */
function agesText(spans: AgeSpan[]): string {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const joined: AgeSpan[] = [];
  for (const s of sorted) {
    const last = joined.at(-1);
    if (last && last[1] !== null && last[1] + 1 === s[0]) last[1] = s[1];
    else joined.push([s[0], s[1]]);
  }
  return joined.map(([min, max]) => (max === null ? `${min}+` : `${min}–${max}`)).join(", ");
}

const genderWord = (g: Gender[] | null) => (g?.length === 1 ? (g[0] === "women" ? "Women" : "Men") : null);

/**
 * The one "People" formatter, for groups and suggestions: "Women 25–44", "Everyone 18+", "Men 65+", "All ages and
 * genders"; Google's "Ages 25–54" and "All ages except 18–24".
 */
function people(platform: AdBudgetPlatform, ages: AgeSpan[] | null, genders: Gender[] | null, agesExcluded: AgeSpan[] = []): string {
  const who = genderWord(genders);
  if (agesExcluded.length) return who ? `${who} · all ages except ${agesText(agesExcluded)}` : `All ages except ${agesText(agesExcluded)}`;
  if (ages?.length) return `${who ?? (platform === "GOOGLE" ? "Ages" : "Everyone")} ${agesText(ages)}`;
  return who ?? "All ages and genders";
}

function placeText(p: AdsPlace): string {
  if (p.kind === "country") return countryName(p.code);
  if (p.kind === "named") return p.radius ? `${p.name} +${p.radius.value.toLocaleString()} ${p.radius.unit}` : p.name;
  if (p.kind === "worldwide") return "Worldwide";
  return `Within ${p.radius.toLocaleString()} ${p.unit} of ${p.name ?? "a pinned place"}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const isEverywhere = (p: AdsPlaces) => !p.list.length && !p.more && !p.other;

/** "France, Belgium and 9 more and 2 other places"; null when there is nothing. */
function placesText(p: AdsPlaces): string | null {
  if (isEverywhere(p)) return null;
  let text = p.list.map(placeText).join(", ");
  if (p.more) text += ` and ${p.more} more`;
  if (p.other) text += text ? ` and ${plural(p.other, "other place", "other places")}` : plural(p.other, "other place", "other places");
  return text;
}

const MEANING: Record<NonNullable<AdsTargetingGroup["locationMeaning"]>, string> = { in: "People in", in_or_interested: "People in or interested in", searching: "People searching for" };

/** Where: "People in: France", "France" (Meta, no meaning line), or "Everywhere"; then "Not shown in: Paris". */
function whereParts(g: AdsTargetingGroup): string[] {
  const places = placesText(g.places);
  const out = [places === null ? "Everywhere" : g.locationMeaning ? `${MEANING[g.locationMeaning]}: ${places}` : places];
  const excluded = placesText(g.excluded);
  if (excluded) out.push(`Not shown in: ${excluded}`);
  return out;
}

/** Meta's line: the people (or Advantage+ with its suggestions), then the places. */
function metaLine(g: AdsTargetingGroup): string {
  if (!g.suggested) return [people("META", g.ages, g.genders), ...whereParts(g)].join(" · ");
  const hard: string[] = [];
  if (!g.suggested.genders && genderWord(g.genders)) hard.push(genderWord(g.genders)!);
  if (g.ages?.length) hard.push(`ages ${agesText(g.ages)}`);
  const suggestedAges = g.suggested.ages ? g.suggestedAges : null;
  const suggestedGenders = g.suggested.genders ? g.genders : null;
  const parts = ["Advantage+ audience", "Meta may go wider", ...hard];
  if (suggestedAges?.length || genderWord(suggestedGenders)) parts.push(`suggested: ${people("META", suggestedAges, suggestedGenders)}`);
  return [...parts, ...whereParts(g)].join(" · ");
}

/**
 * "Signals Google may use: Women · ages 25–44 · search themes: … and 4 more · audiences: Past buyers · 3 audience
 * segments"; null when nothing is left to show (no empty line).
 */
function signalsLine(s: AdsSignals): string | null {
  const parts: string[] = [];
  const who = genderWord(s.genders);
  if (who) parts.push(who);
  if (s.ages?.length) parts.push(`ages ${agesText(s.ages)}`);
  if (s.searchThemes.length) parts.push(`search themes: ${s.searchThemes.join(", ")}${s.moreThemes ? ` and ${s.moreThemes} more` : ""}`);
  if (s.audienceNames.length) parts.push(`audiences: ${s.audienceNames.join(", ")}`);
  if (s.audiencesUnread) parts.push("audiences set");
  if (s.segments) parts.push(plural(s.segments, "audience segment", "audience segments"));
  return parts.length ? `Signals Google may use: ${parts.join(" · ")}` : null;
}

/** A group's title: its names ("A, B, C +2" from moreNames), "(paused)", "Other ad groups", or none for the campaign as a whole. */
function title(platform: AdBudgetPlatform, g: AdsTargetingGroup): string | null {
  if (!g.names.length) return g.otherAdGroups ? "Other ad groups" : null;
  const untitled = platform === "META" ? "Untitled ad set" : "Untitled ad group";
  return `${g.names.map((n) => n || untitled).join(", ")}${g.moreNames ? ` +${g.moreNames}` : ""}${g.paused ? " (paused)" : ""}`;
}

/** Who a campaign is shown to, as plain lines: never a raw platform value. */
export function targetingLines(platform: AdBudgetPlatform, t: NonNullable<TargetingView["targeting"]>): TargetingLines {
  const groups = t.groups.flatMap((g, i) => {
    let line: string | null;
    if (g.signals) line = signalsLine(g.signals);
    else if (platform === "META") line = metaLine(g);
    else if (t.setByGoogle && i === 0) {
      line = ["Performance Max", "Google picks who sees the ads", ...whereParts(g), ...(g.agesExcluded.length ? [`Not shown to ages ${agesText(g.agesExcluded)}`] : [])].join(" · ");
    } else line = [...whereParts(g), people("GOOGLE", g.ages, g.genders, g.agesExcluded)].join(" · ");
    return line === null ? [] : [{ title: title(platform, g), lines: [line] }];
  });
  const from = platform === "META" ? "Meta" : "Google";
  const time = new Date(t.readAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const footer = [`Read from ${from} at ${time} (your time)`];
  if (t.more) footer.push(platform === "META" ? `and ${plural(t.more, "more ad set", "more ad sets")} (see Ads Manager)` : `and ${plural(t.more, "more ad group", "more ad groups")} (see Google Ads)`);
  return { groups, footer };
}

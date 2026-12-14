import { describe, expect, it } from "vitest";
import { targetingLines, type TargetingView } from "@/components/performance/ads-targeting-lines";
import type { AdsPlaces, AdsSignals, AdsTargetingGroup } from "@/shared";

const none: AdsPlaces = { list: [], more: 0, other: 0 };
const group = (o: Partial<AdsTargetingGroup> = {}): AdsTargetingGroup => ({
  names: [], moreNames: 0, paused: false, places: none, excluded: none, locationMeaning: null, ages: null, agesExcluded: [], genders: null,
  suggested: null, suggestedAges: null, signals: null, otherAdGroups: false, ...o,
});
const FR_BE: AdsPlaces = { list: [{ kind: "country", code: "FR" }, { kind: "country", code: "BE" }], more: 0, other: 0 };
const READ_AT = "2026-12-14T09:42:00.000Z";
const view = (groups: AdsTargetingGroup[], o: Partial<NonNullable<TargetingView["targeting"]>> = {}): NonNullable<TargetingView["targeting"]> => ({ readAt: READ_AT, groups, more: 0, setByGoogle: false, ...o });
const lines = (platform: "META" | "GOOGLE", groups: AdsTargetingGroup[], o: Partial<NonNullable<TargetingView["targeting"]>> = {}) => targetingLines(platform, view(groups, o));
const only = (platform: "META" | "GOOGLE", g: Partial<AdsTargetingGroup>) => lines(platform, [group(g)]).groups[0];
const France = new Intl.DisplayNames(undefined, { type: "region" }).of("FR");
const Belgium = new Intl.DisplayNames(undefined, { type: "region" }).of("BE");
const signals = (o: Partial<AdsSignals> = {}): AdsSignals => ({ ages: null, genders: null, audienceNames: [], segments: 0, searchThemes: [], moreThemes: 0, ...o });

describe("targetingLines: people", () => {
  it.each([
    [{ ages: [[25, 34], [35, 44]], genders: ["women"] }, "Women 25–44"],
    [{ ages: [[18, null]] }, "Everyone 18+"],
    [{ ages: [[65, null]], genders: ["men"] }, "Men 65+"],
    [{}, "All ages and genders"],
    [{ ages: [[18, 24], [35, 44]] }, "Everyone 18–24, 35–44"],
    [{ genders: ["women"] }, "Women"],
  ] as [Partial<AdsTargetingGroup>, string][])("Meta %o reads %s, places after", (g, people) => {
    expect(only("META", { ...g, places: FR_BE }).lines).toEqual([`${people} · ${France}, ${Belgium}`]);
  });

  it("Google: places first with their meaning, then the people", () => {
    expect(only("GOOGLE", { places: FR_BE, locationMeaning: "in_or_interested" }).lines).toEqual([`People in or interested in: ${France}, ${Belgium} · All ages and genders`]);
    expect(only("GOOGLE", { places: FR_BE, locationMeaning: "in", ages: [[25, 34], [35, 44], [45, 54]] }).lines).toEqual([`People in: ${France}, ${Belgium} · Ages 25–54`]);
    expect(only("GOOGLE", { places: FR_BE, locationMeaning: "searching", ages: [[25, 34]], agesExcluded: [[18, 24]] }).lines).toEqual([`People searching for: ${France}, ${Belgium} · All ages except 18–24`]);
    expect(only("GOOGLE", { places: FR_BE, locationMeaning: null }).lines).toEqual([`${France}, ${Belgium} · All ages and genders`]);
  });

  it("Advantage+: Meta may go wider, the minimum age is a limit, the rest suggested", () => {
    const g = only("META", { places: { list: [{ kind: "country", code: "FR" }], more: 0, other: 0 }, ages: [[18, null]], genders: ["women"], suggested: { ages: true, genders: true }, suggestedAges: [[25, 44]] });
    expect(g.lines).toEqual([`Advantage+ audience · Meta may go wider · ages 18+ · suggested: Women 25–44 · ${France}`]);
    const genderOnly = only("META", { places: FR_BE, ages: [[25, 44]], genders: ["men"], suggested: { ages: false, genders: true } });
    expect(genderOnly.lines).toEqual([`Advantage+ audience · Meta may go wider · ages 25–44 · suggested: Men · ${France}, ${Belgium}`]);
  });
});

describe("targetingLines: places", () => {
  it("named, radius, worldwide, more and other places; exclusions", () => {
    const places: AdsPlaces = { list: [{ kind: "named", name: "Lyon", country: "FR" }, { kind: "radius", name: "Lyon", radius: 10, unit: "km" }, { kind: "radius", name: null, radius: 5, unit: "mi" }, { kind: "worldwide" }], more: 9, other: 2 };
    expect(only("META", { places, excluded: { list: [{ kind: "named", name: "Paris", country: "FR" }], more: 0, other: 0 } }).lines).toEqual([
      "All ages and genders · Lyon, Within 10 km of Lyon, Within 5 mi of a pinned place, Worldwide and 9 more and 2 other places · Not shown in: Paris",
    ]);
  });

  it("a city or place with Meta's radius reads 'Paris +40 km'", () => {
    const places: AdsPlaces = { list: [{ kind: "named", name: "Paris", country: "FR", radius: { value: 40, unit: "km" } }, { kind: "named", name: "Shop", country: null, radius: { value: 2, unit: "mi" } }], more: 0, other: 0 };
    expect(only("META", { places }).lines).toEqual(["All ages and genders · Paris +40 km, Shop +2 mi"]);
  });

  it("a name that looks like a count is still a name", () => {
    expect(lines("GOOGLE", [group({ names: ["+3"], places: FR_BE })]).groups[0].title).toBe("+3");
  });

  it("'Everywhere' only when nothing at all is set; other places alone are not everywhere", () => {
    expect(only("GOOGLE", { locationMeaning: "in" }).lines).toEqual(["Everywhere · All ages and genders"]);
    expect(only("GOOGLE", { locationMeaning: "in", places: { list: [], more: 0, other: 1 } }).lines).toEqual(["People in: 1 other place · All ages and genders"]);
    expect(only("META", { places: { list: [], more: 0, other: 3 } }).lines).toEqual(["All ages and genders · 3 other places"]);
  });
});

describe("targetingLines: groups", () => {
  it("names merged, paused marked, the campaign group as 'Other ad groups', empty names labelled", () => {
    const r = lines("GOOGLE", [
      group({ otherAdGroups: true, places: FR_BE, locationMeaning: "in" }),
      group({ names: ["Spring UK", "Spring IE"], paused: true, places: FR_BE, locationMeaning: "in", agesExcluded: [[18, 24]], ages: [[25, null]] }),
      group({ names: ["A", "B", "C"], moreNames: 2, places: FR_BE, locationMeaning: "in", genders: ["women"] }),
      group({ names: [""], places: FR_BE, locationMeaning: "in", genders: ["men"] }),
    ]);
    expect(r.groups.map((g) => g.title)).toEqual(["Other ad groups", "Spring UK, Spring IE (paused)", "A, B, C +2", "Untitled ad group"]);
    expect(r.groups[1].lines).toEqual([`People in: ${France}, ${Belgium} · All ages except 18–24`]);
    expect(r.groups[2].lines).toEqual([`People in: ${France}, ${Belgium} · Women`]);
    expect(lines("META", [group({ names: [""] })]).groups[0].title).toBe("Untitled ad set");
    expect(lines("GOOGLE", [group({ locationMeaning: "in" })]).groups[0].title).toBeNull();
  });

  it("Performance Max: Google picks, then the signals as hints, never as people", () => {
    const r = lines("GOOGLE", [
      group({ places: { list: [{ kind: "country", code: "FR" }], more: 0, other: 0 }, locationMeaning: "in", ages: [[25, null]], agesExcluded: [[18, 24]] }),
      group({ names: ["Winter boots"], signals: signals({ genders: ["women"], ages: [[25, 34], [35, 44]], searchThemes: ["trail shoes", "running socks"], moreThemes: 4, audienceNames: ["Past buyers"], segments: 3 }) }),
      group({ names: ["Gift ideas"], paused: true, signals: signals({ searchThemes: ["gifts"], audiencesUnread: true, segments: 1 }) }),
    ], { setByGoogle: true });
    expect(r.groups.map((g) => [g.title, g.lines])).toEqual([
      [null, [`Performance Max · Google picks who sees the ads · People in: ${France} · Not shown to ages 18–24`]],
      ["Winter boots", ["Signals Google may use: Women · ages 25–44 · search themes: trail shoes, running socks and 4 more · audiences: Past buyers · 3 audience segments"]],
      ["Gift ideas (paused)", ["Signals Google may use: search themes: gifts · audiences set · 1 audience segment"]],
    ]);
  });

  it("a signal with nothing to show adds no line, and its group is left out", () => {
    const r = lines("GOOGLE", [group({ places: FR_BE, locationMeaning: "in" }), group({ names: ["Empty"], signals: signals({}) })], { setByGoogle: true });
    expect(r.groups.map((g) => g.title)).toEqual([null]);
  });

  it("a bare Performance Max campaign still says Google picks", () => {
    expect(lines("GOOGLE", [group()], { setByGoogle: true }).groups[0].lines).toEqual(["Performance Max · Google picks who sees the ads · Everywhere"]);
  });

  it("never shows a raw platform value", () => {
    const r = JSON.stringify(lines("GOOGLE", [group({ places: FR_BE, locationMeaning: "in_or_interested", genders: ["women"], agesExcluded: [[18, 24]], ages: [[25, null]] })]));
    expect(r).not.toMatch(/AGE_RANGE_|PRESENCE|FEMALE|in_or_interested/);
  });
});

describe("targetingLines: footer", () => {
  it("says when it was read in the viewer's time, and how many more groups there are", () => {
    const time = new Date(READ_AT).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    expect(lines("GOOGLE", [group()], { more: 3 }).footer).toEqual([`Read from Google at ${time} (your time)`, "and 3 more ad groups (see Google Ads)"]);
    expect(lines("META", [group()]).footer).toEqual([`Read from Meta at ${time} (your time)`]);
    expect(lines("META", [group()], { more: 1 }).footer[1]).toBe("and 1 more ad set (see Ads Manager)");
  });
});

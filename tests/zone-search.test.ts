import { describe, expect, it } from "vitest";
import { ZONE_COUNTRIES } from "@/lib/zone-countries";
import { allZoneIds, buildZoneIndex, fillZoneNames, fold, indexZones, searchZones, zoneOffsetLabel, type ZoneEntry } from "@/lib/zone-options";

const WINTER = new Date("2026-01-15T12:00:00Z");
const index = (): ZoneEntry[] => {
  const all = indexZones(allZoneIds(), ZONE_COUNTRIES);
  fillZoneNames(all, WINTER, undefined, (work) => work({ timeRemaining: () => Infinity }));
  return all;
};
const ids = (all: ZoneEntry[], q: string, limit = 8) => searchZones(all, q, limit).hits.map((e) => e.id);

describe("zone countries", () => {
  // Depends on the ICU in this Node (and, in the app, each browser's): a newer ICU can list a zone this tzdb table lacks.
  // Then run scripts/zone-countries.mjs on a newer zone.tab. Zones with no country stay findable by city and id.
  it("names a country for every zone this runtime lists", () => {
    const missing = allZoneIds().filter((id) => !ZONE_COUNTRIES[id]);
    expect(missing).toEqual([]);
  });
});

describe("zone search", () => {
  const all = index();
  it("finds Kolkata by city, country, code, abbreviation, old name and id", () => {
    for (const q of ["kolkata", "Kolk", "india", "IN", "calcutta", "Asia/Kol", "asia kol"]) expect(ids(all, q), q).toContain("Asia/Kolkata");
    // An abbreviation several zones share lists them all, by city: "N more, keep typing" covers the rest.
    expect(ids(all, "IST", 50)).toContain("Asia/Kolkata");
  });
  it("finds Paris by city, country and abbreviation", () => {
    for (const q of ["paris", "france"]) expect(ids(all, q), q).toContain("Europe/Paris");
    expect(ids(all, "CET", 100)).toContain("Europe/Paris");
  });
  it("ranks a city prefix first", () => {
    expect(ids(all, "paris")[0]).toBe("Europe/Paris");
    // A city that starts with the query beats a country that does ("india": Indianapolis, then Kolkata).
    expect(ids(all, "india").indexOf("Asia/Kolkata")).toBeGreaterThan(ids(all, "india").indexOf("America/Indiana/Indianapolis"));
  });
  it("finds UTC, ignores accents and treats the query as text, not a pattern", () => {
    expect(ids(all, "utc")).toContain("UTC");
    expect(ids(all, "sao paulo")).toContain("America/Sao_Paulo");
    expect(ids(all, "zzz")).toEqual([]);
    // Literal text: "(burma" is in "Myanmar (Burma)"; ".*" and "[a-z]" match nothing.
    expect(ids(all, "(burma")).toEqual(["Asia/Yangon"]);
    expect(ids(all, ".*")).toEqual([]);
    expect(ids(all, "[a-z]")).toEqual([]);
  });
  it("shows at most 8 and counts the rest", () => {
    const r = searchZones(all, "america");
    expect(r.hits).toHaveLength(8);
    expect(r.more).toBeGreaterThan(50);
  });
  it("matches nothing for a blank query", () => {
    expect(searchZones(all, "  ")).toEqual({ hits: [], more: 0 });
  });
  it("carries the English country name", () => {
    expect(all.find((e) => e.id === "Asia/Kolkata")).toMatchObject({ city: "Kolkata", country: "India", countryCode: "IN" });
    expect(all.find((e) => e.id === "UTC")).toMatchObject({ city: "UTC", country: "" });
  });
});

describe("zone index", () => {
  it("is built once and fills names while the idle turn has time left, skipping zones already named", async () => {
    const a = await buildZoneIndex();
    expect(await buildZoneIndex()).toBe(a);
    // Each idle turn has room for 50 zones: time is checked after each one past the first 10, so 60 are named a turn.
    const run = () => {
      const queued: ((d: { timeRemaining: () => number }) => void)[] = [];
      let done = false;
      fillZoneNames(a, WINTER, () => (done = true), (w) => queued.push(w));
      let turns = 0;
      while (queued.length) {
        let left = 50;
        queued.shift()!({ timeRemaining: () => (left-- > 0 ? 10 : 0) });
        turns++;
      }
      return { done, turns };
    };
    const first = run();
    expect(first.done).toBe(true);
    expect(first.turns).toBeGreaterThan(1);
    expect(a.find((e) => e.id === "Europe/Paris")!.keys.long).toBe("central european time");
    // A second fill (the tab opened again) finds every zone that has a name already done.
    const unnamed = a.filter((e) => e.keys.abbr === undefined && e.keys.long === undefined).length;
    expect(run().turns).toBeLessThanOrEqual(Math.max(1, Math.ceil(unnamed / 60)));
  });
  it("names a few zones in a turn with no time left, so a turn forced by the timeout still moves on", () => {
    const all = indexZones(allZoneIds().slice(0, 25), ZONE_COUNTRIES);
    let turns = 0;
    const queued: ((d: { timeRemaining: () => number }) => void)[] = [];
    fillZoneNames(all, WINTER, undefined, (w) => queued.push(w));
    while (queued.length) {
      queued.shift()!({ timeRemaining: () => 0 });
      turns++;
    }
    expect(turns).toBe(Math.ceil(all.length / 10));
    expect(all.every((e) => e.keys.long)).toBe(true);
  });
  it("labels an offset, or null for an unknown zone", () => {
    expect(zoneOffsetLabel("Asia/Kolkata", WINTER)).toBe("UTC+05:30");
    expect(zoneOffsetLabel("Mars/Olympus", WINTER)).toBeNull();
  });
  it("folds case, accents and underscores", () => {
    expect(fold("  São_Paulo ")).toBe("sao paulo");
  });
});

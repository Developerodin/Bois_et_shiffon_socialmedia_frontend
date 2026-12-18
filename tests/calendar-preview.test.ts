import { describe, expect, it } from "vitest";
import { groupByDay } from "@/lib/calendar-month";
import { afterChange, afterTab, alsoOnPosts, dayTabs, EMPTY_SELECTION, firstDay, keptValue, monthDays, monthOfDay, monthOrder, nextWaiting, NO_DATE, parseDay, parseShow, queueOrder, readKept, resolvePreview, sameIdea, step, withPreviewLink, type Kept, type PreviewSelection } from "@/lib/calendar-preview";

const post = (id: string, channel = "FACEBOOK_POST", scheduledFor = "2026-12-16T09:00:00Z", title = id) => ({ id, title, channel, scheduledFor });
const days = monthDays({ y: 2026, m: 11 });
const today = "2026-12-15";
const resolve = (posts: ReturnType<typeof post>[], sel: Partial<PreviewSelection> = {}, over: Partial<Parameters<typeof resolvePreview>[0]> = {}) =>
  resolvePreview({ sel: { ...EMPTY_SELECTION, ...sel }, byDay: groupByDay(posts, "UTC"), days, today, openId: null, withTabs: true, ...over });

describe("days", () => {
  it("are the month's own, from the 1st, without the grid's neighbours", () => {
    expect(days).toHaveLength(31);
    expect([days[0], days[30]]).toEqual(["2026-12-01", "2026-12-31"]);
    expect(monthDays({ y: 2028, m: 1 })).toHaveLength(29);
  });
  it("start at today, else the next day with posts, else the last one before", () => {
    const has = (...d: string[]) => (day: string) => d.includes(day);
    expect(firstDay(days, has("2026-12-02", "2026-12-15", "2026-12-20"), today)).toBe("2026-12-15");
    expect(firstDay(days, has("2026-12-02", "2026-12-20"), today)).toBe("2026-12-20");
    expect(firstDay(days, has("2026-12-02", "2026-12-04"), today)).toBe("2026-12-04");
    expect(firstDay(days, has(), today)).toBeNull();
  });
  it("start at the first with posts in another month, past or coming", () => {
    const has = (day: string) => ["2026-12-05", "2026-12-20"].includes(day);
    expect(firstDay(days, has, "2027-01-10")).toBe("2026-12-05");
    expect(firstDay(days, has, "2026-11-10")).toBe("2026-12-05");
  });
  it("hold a post near midnight on the brand's day, also when the clock changes", () => {
    const at = (iso: string, zone: string) => [...groupByDay([post("a", "X_POST", iso)], zone).keys()][0];
    expect(at("2026-12-15T19:30:00Z", "Asia/Kolkata")).toBe("2026-12-16");
    expect(at("2026-12-16T04:30:00Z", "America/New_York")).toBe("2026-12-15");
    // New York, 1 Nov 2026: 00:30 before the change (UTC-4) and 23:30 after it (UTC-5) are one day.
    expect(at("2026-11-01T04:30:00Z", "America/New_York")).toBe("2026-11-01");
    expect(at("2026-11-02T04:30:00Z", "America/New_York")).toBe("2026-11-01");
    expect(monthDays({ y: 2026, m: 10 }).filter((d) => d === "2026-11-01")).toHaveLength(1);
  });
});

describe("queue", () => {
  it("goes by time, then title, then id, whatever order the poll brings", () => {
    const a = post("1", "X_POST", "2026-12-16T09:00:00Z", "B"), b = post("2", "X_POST", "2026-12-16T09:00:00Z", "A"), c = post("3", "X_POST", "2026-12-16T08:00:00Z", "Z"), d = post("0", "X_POST", "2026-12-16T09:00:00Z", "B");
    for (const list of [[a, b, c, d], [d, c, b, a]]) expect(queueOrder(list).map((p) => p.id)).toEqual(["3", "2", "0", "1"]);
  });
  it("steps to the neighbours and stops at the ends of the day", () => {
    expect(step(["a", "b", "c"], "b", 1)).toBe("c");
    expect(step(["a", "b", "c"], "b", -1)).toBe("a");
    expect(step(["a", "b", "c"], "c", 1)).toBeNull();
    expect(step(["a", "b", "c"], "a", -1)).toBeNull();
    expect(step(["a", "b"], null, 1)).toBe("a");
    expect(step([], null, 1)).toBeNull();
  });
});

describe("posts without a date", () => {
  const undated = (id: string, channel = "X_POST") => ({ ...post(id, channel), scheduledFor: null });
  const byDay = new Map([["2026-12-16", [post("a")]], [NO_DATE, [undated("z"), undated("y", "FACEBOOK_POST")]]]);
  const at = (sel: Partial<PreviewSelection>, over = {}) => resolvePreview({ sel: { ...EMPTY_SELECTION, ...sel }, byDay: byDay as never, days, today, openId: null, withTabs: true, ...over });
  it("are a queue like a day's: by title, with tabs, and never the day a month opens on", () => {
    const r = at({ day: NO_DATE });
    expect([r.queue.map((p) => p.id), r.id, r.tabs.length]).toEqual([["y", "z"], "y", 2]);
    expect(at({ day: NO_DATE, id: "z", tab: "x" })).toMatchObject({ id: "z", tab: "x" });
    expect(at({}).day).toBe("2026-12-16");
  });
  it("hold the post open in the review panel, until it has a date", () => {
    expect(at({ day: "2026-12-16", id: "a" }, { openId: "z" })).toMatchObject({ day: NO_DATE, id: "z", elsewhere: false });
    expect(at({ day: NO_DATE, id: "a" }, { openId: "a" })).toMatchObject({ day: "2026-12-16", id: "a" });
  });
});

describe("the same idea", () => {
  it("is its other posts of the month, in the days' order; none for a post without an idea", () => {
    const of = (id: string, at: string, opportunityId: string | null) => ({ ...post(id, "X_POST", at), opportunityId });
    const list = [of("c", "2026-12-20T09:00:00Z", "i"), of("b", "2026-12-16T10:00:00Z", "i"), of("a", "2026-12-16T09:00:00Z", "i"), of("x", "2026-12-16T09:00:00Z", null), of("y", "2026-12-17T09:00:00Z", null), of("jan", "2027-01-01T09:00:00Z", "i")];
    const month = monthOrder(groupByDay(list, "UTC"), days);
    expect(month.map((p) => p.id)).toEqual(["a", "x", "b", "y", "c"]);
    expect(sameIdea(month, list[1]).map((p) => p.id)).toEqual(["a", "c"]);
    expect(sameIdea(month, list[3])).toEqual([]);
  });
});

describe("the next one waiting", () => {
  const at = (id: string, day: number, status = "AWAITING_APPROVAL") => ({ ...post(id, "X_POST", `2026-12-${day}T09:00:00Z`), status });
  const list = [at("a", 10), at("b", 12, "SCHEDULED"), at("c", 16), at("d", 20)];
  const next = (id: string | null, day: string | null = null, posts = list) => nextWaiting(posts, id, day, (p) => p.scheduledFor.slice(0, 10))?.id ?? null;
  it("is after the selected post, then the earliest", () => {
    expect([next("a"), next("b"), next("c"), next("d")]).toEqual(["c", "c", "d", "a"]);
    expect(next(null)).toBe("a");
  });
  it("starts at the day of a post that left the list", () => {
    expect([next("gone", "2026-12-12"), next("gone", "2026-12-21"), next("u", NO_DATE)]).toEqual(["c", "a", "a"]);
  });
  it("is none when only the selected post waits, or no post does", () => {
    expect(next("a", null, [list[0], list[1]])).toBeNull();
    expect(next("b", null, [list[1]])).toBeNull();
    expect(next("b", null, [list[0], list[1]])).toBe("a");
  });
});

describe("channel tabs", () => {
  it("are one per platform, Instagram's formats together, with counts", () => {
    expect(dayTabs([post("a", "X_POST"), post("b", "INSTAGRAM_REEL"), post("c", "INSTAGRAM_STORY"), post("d", "NEW_THING")])).toEqual([{ key: "instagram", count: 2 }, { key: "x", count: 1 }, { key: "NEW_THING", count: 1 }]);
  });
  it("keep the post, else take the same place, else the first", () => {
    expect(afterTab(["a", "b", "c"], "b", ["b", "c"])).toBe("b");
    expect(afterTab(["i1", "i2"], "i2", ["f1", "f2"])).toBe("f2");
    expect(afterTab(["i1", "i2", "i3"], "i3", ["f1", "f2"])).toBe("f1");
    expect(afterTab(["i1"], "i1", [])).toBeNull();
  });
  it("only filter: Next walks the whole day on All, and one channel on its tab (plan 2.1)", () => {
    const posts = [post("i1", "INSTAGRAM_POST", "2026-12-16T08:00:00Z"), post("f1", "FACEBOOK_POST", "2026-12-16T09:00:00Z"), post("i2", "INSTAGRAM_REEL", "2026-12-16T10:00:00Z")];
    const all = resolve(posts, { day: "2026-12-16", id: "i1" });
    expect(step(all.queue.map((p) => p.id), all.id, 1)).toBe("f1");
    const ig = resolve(posts, { day: "2026-12-16", id: "i1", tab: "instagram" });
    expect(step(ig.queue.map((p) => p.id), ig.id, 1)).toBe("i2");
    expect(ig.day).toBe("2026-12-16");
  });
  it("show on two channels or more, and not under the calendar's own channel filter (plan 2.2)", () => {
    const two = [post("a", "X_POST"), post("b", "FACEBOOK_POST")];
    expect(resolve(two).tabs).toHaveLength(2);
    expect(resolve([two[0]]).tabs).toEqual([]);
    const filtered = resolve(two, { tab: "x" }, { withTabs: false });
    expect([filtered.tabs, filtered.tab]).toEqual([[], null]);
  });
});

describe("what is selected", () => {
  const d = "2026-12-16";
  const a = post("a", "X_POST", `${d}T08:00:00Z`), b = post("b", "FACEBOOK_POST", `${d}T09:00:00Z`), c = post("c", "X_POST", `${d}T10:00:00Z`);

  it("starts on the first post of the first day", () => {
    expect(resolve([b, a])).toMatchObject({ day: d, id: "a", tab: null });
  });
  it("after a post leaves the day: the next one, else the one before; the day stays", () => {
    expect(afterChange(["a", "b", "c"], "b", ["a", "c"])).toBe("c");
    expect(afterChange(["a", "b", "c"], "c", ["a", "b"])).toBe("b");
    expect(afterChange(["a"], "a", [])).toBeNull();
    const moved = { ...b, scheduledFor: "2026-12-20T09:00:00Z" };
    expect(resolve([a, c, moved], { day: d, id: "b", order: ["a", "b", "c"] })).toMatchObject({ day: d, id: "c" });
  });
  it("keeps a day the filters emptied", () => {
    expect(resolve([post("z", "X_POST", "2026-12-20T09:00:00Z")], { day: d, id: "b", order: ["b"] })).toMatchObject({ day: d, id: null, queue: [] });
  });
  it("takes another month's own day after paging", () => {
    expect(resolve([a], { day: "2026-11-03", id: "old" })).toMatchObject({ day: d, id: "a" });
  });
  it("follows the post open in the review panel, its day and, when its channel differs, All", () => {
    const later = post("l", "X_POST", "2026-12-20T09:00:00Z");
    expect(resolve([a, b, c, later], { day: d, id: "a" }, { openId: "l" })).toMatchObject({ day: "2026-12-20", id: "l", elsewhere: false });
    expect(resolve([a, b, c], { day: d, id: "a", tab: "x" }, { openId: "c" })).toMatchObject({ id: "c", tab: "x" });
    expect(resolve([a, b, c], { day: d, id: "a", tab: "x" }, { openId: "b" })).toMatchObject({ id: "b", tab: null });
  });
  it("selects nothing while the review panel shows a post this month's list doesn't hold", () => {
    expect(resolve([a, b], { day: d, id: "a" }, { openId: "undated" })).toMatchObject({ day: d, id: null, elsewhere: true });
  });
});

describe("read previews", () => {
  const ok = (v: string) => v !== "failed";
  const MIN = 60_000;
  it("are kept one minute, and a read that is out is joined", async () => {
    const kept: Kept<string> = new Map();
    let reads = 0;
    const read = async () => `v${++reads}`;
    const both = [readKept(kept, "a", 0, read, ok), readKept(kept, "a", 1, read, ok)];
    expect(keptValue(kept, "a", 1)).toBeNull();
    expect(await Promise.all(both)).toEqual(["v1", "v1"]);
    expect(keptValue(kept, "a", MIN - 1)).toBe("v1");
    expect(keptValue(kept, "a", MIN)).toBeNull();
    expect(await readKept(kept, "a", MIN, read, ok)).toBe("v2");
  });
  it("are thirty at most, the oldest out first, and no failure", async () => {
    const kept: Kept<string> = new Map();
    for (let n = 0; n < 31; n++) await readKept(kept, `k${n}`, n, async () => "v", ok);
    expect(kept.size).toBe(30);
    expect([keptValue(kept, "k0", 31), keptValue(kept, "k1", 31)]).toEqual([null, "v"]);
    expect(await readKept(kept, "bad", 31, async () => "failed", ok)).toBe("failed");
    expect(kept.has("bad")).toBe(false);
  });
});

describe("the address", () => {
  it("takes a real day and an id, nothing else", () => {
    expect(parseDay("2026-12-16")).toBe("2026-12-16");
    for (const bad of [null, "", "2026-02-30", "2026-13-01", "16-12-2026", "2026-12-16T00:00"]) expect(parseDay(bad)).toBeNull();
    expect(parseShow("cm4x_9-Z")).toBe("cm4x_9-Z");
    for (const bad of [null, "", "a/b", "<x>", "a".repeat(65)]) expect(parseShow(bad)).toBeNull();
  });
  it("takes the day and post in place, and out again, keeping the rest", () => {
    expect(withPreviewLink("?post=p&day=2026-12-01&show=a&cf_need=week", { day: "2026-12-16", show: "b" })).toBe("post=p&day=2026-12-16&show=b&cf_need=week");
    expect(withPreviewLink("at=2026-12&day=2026-12-01&show=a", { day: "2026-12-16", show: null })).toBe("at=2026-12&day=2026-12-16");
    expect(withPreviewLink("post=p&day=2026-12-01&show=a", null)).toBe("post=p");
    expect(monthOfDay("2026-01-31")).toEqual({ y: 2026, m: 0 });
    expect([parseDay("none"), monthOfDay("none"), parseDay("None")]).toEqual(["none", null, null]);
  });
  it("names a post its day doesn't hold: the day's first", () => {
    expect(resolve([post("a"), post("b")], { day: "2026-12-16", id: "foreign" })).toMatchObject({ day: "2026-12-16", id: "a" });
  });
});

describe("also on", () => {
  const of = (id: string, brief: object | null = null, opportunityId: string | null = null, scheduledFor: string | null = null) => ({ id, brief, opportunityId, scheduledFor });
  const ids = (posts: readonly { id: string }[]) => posts.map((p) => p.id);
  it("lists the posts made together first, dated or not, then the same idea's others, each once", () => {
    const list = [of("idea", null, "i"), of("a", { group: "g" }, "i"), of("b", { group: "g" }), of("c", { group: "g" }, "i", "2026-12-20T09:00:00Z"), of("x", { group: "other" })];
    expect(ids(alsoOnPosts(list, list[1]!))).toEqual(["b", "c", "idea"]);
    expect(ids(alsoOnPosts(list, list[4]!))).toEqual([]);
  });
  it("links pairs made before groups were stored, from either side, and a later copy of them", () => {
    const list = [of("ig"), of("fb", { requestId: "also:ig" }), of("x", { group: "ig", requestId: "also:ig:x" }), of("alone")];
    expect(ids(alsoOnPosts(list, list[0]!))).toEqual(["fb", "x"]);
    expect(ids(alsoOnPosts(list, list[1]!))).toEqual(["ig", "x"]);
    expect(ids(alsoOnPosts(list, list[3]!))).toEqual([]);
  });
  it("takes the server's group when it is given", () => {
    const list = [of("a", null, "i"), of("b", null, "i")];
    expect(ids(alsoOnPosts(list, list[0]!, [{ id: "far" }, { id: "b" }]))).toEqual(["far", "b"]);
  });
});

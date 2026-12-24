import { describe, expect, it } from "vitest";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { activeFilterCount, CHANNEL_GROUPS, calendarHref, channelOptions, channelsOf, filterFromSearch, filterItems, filterToSearch, isBlocked, isOverdue, isThisWeek, localFilter, ownerLabel, withFilter, type CalendarItem } from "@/lib/calendar-filter";

const now = new Date("2026-11-20T12:00:00Z");
const past = "2026-11-19T12:00:00Z";
const soon = "2026-11-22T12:00:00Z";
const far = "2026-12-30T12:00:00Z";
function item(p: Partial<CalendarItem> = {}): CalendarItem {
  return { id: "a", channel: "INSTAGRAM_POST", status: "PLANNED", scheduledFor: null, publishIssue: null, latest: null, ...p };
}

describe("isOverdue", () => {
  it("is a post in the pipeline whose date has passed", () => {
    for (const status of ["PLANNED", "BRIEF_READY", "DRAFT_REVIEW", "AWAITING_APPROVAL", "APPROVED"]) expect(isOverdue(item({ status, scheduledFor: past }), now)).toBe(true);
  });
  it("is not a future, undated or published post", () => {
    expect(isOverdue(item({ scheduledFor: soon }), now)).toBe(false);
    expect(isOverdue(item(), now)).toBe(false);
    expect(isOverdue(item({ status: "PUBLISHED", scheduledFor: past }), now)).toBe(false);
  });
  it("is a scheduled post only once it is more than 15 minutes late (its publish job never ran)", () => {
    expect(isOverdue(item({ status: "SCHEDULED", scheduledFor: "2026-11-20T11:50:00Z" }), now)).toBe(false);
    expect(isOverdue(item({ status: "SCHEDULED", scheduledFor: "2026-11-20T11:44:00Z" }), now)).toBe(true);
    expect(isOverdue(item({ status: "SCHEDULED", scheduledFor: past }), now)).toBe(true);
  });
  it("is a by-hand story past its time while it is still open, never a closed one", () => {
    expect(isOverdue(item({ status: "SCHEDULED", byHand: true, scheduledFor: past }), now)).toBe(true);
    expect(isOverdue(item({ status: "SCHEDULED", byHand: true, scheduledFor: soon }), now)).toBe(false);
    for (const status of ["PUBLISHED", "REVIEWED", "REJECTED", "CANCELLED"]) expect(isOverdue(item({ status, byHand: true, scheduledFor: past }), now)).toBe(false);
  });
});

describe("isBlocked", () => {
  it("is BLOCKED, a blocker check or a publish issue", () => {
    expect(isBlocked(item({ status: "BLOCKED" }))).toBe(true);
    expect(isBlocked(item({ status: "DRAFT_REVIEW", latest: { check: { overall: "BLOCKER" } } }))).toBe(true);
    expect(isBlocked(item({ publishIssue: "FAILED" }))).toBe(true);
    expect(isBlocked(item({ latest: { check: { overall: "WARN" } } }))).toBe(false);
    expect(isBlocked(item())).toBe(false);
  });
  it("ignores finished posts", () => {
    expect(isBlocked(item({ status: "PUBLISHED", latest: { check: { overall: "BLOCKER" } } }))).toBe(false);
    expect(isBlocked(item({ status: "REVIEWED", publishIssue: "CHECK" }))).toBe(false);
  });
});

describe("isThisWeek", () => {
  it("is an unfinished post due within seven days", () => {
    expect(isThisWeek(item({ scheduledFor: soon }), now)).toBe(true);
    expect(isThisWeek(item({ status: "PUBLISHED", scheduledFor: soon }), now)).toBe(false);
    expect(isThisWeek(item({ scheduledFor: far }), now)).toBe(false);
    expect(isThisWeek(item({ scheduledFor: past }), now)).toBe(false);
  });
  it("with the brand's zone, whole days: today and the 6 after it, never half of the eighth (N1)", () => {
    // Now: 20 Nov 13:00 in Paris; the window ends at the end of 26 Nov there.
    const paris = "Europe/Paris";
    expect(isThisWeek(item({ scheduledFor: "2026-11-26T22:30:00Z" }), now, paris)).toBe(true);
    // 27 Nov 10:00 and 11:00 in Paris: both inside 7 × 24 h of now (till 27 Nov 13:00), both out on brand days.
    expect(isThisWeek(item({ scheduledFor: "2026-11-27T09:00:00Z" }), now)).toBe(true);
    expect(isThisWeek(item({ scheduledFor: "2026-11-27T09:00:00Z" }), now, paris)).toBe(false);
    expect(isThisWeek(item({ scheduledFor: "2026-11-27T10:00:00Z" }), now, paris)).toBe(false);
    expect(filterItems([item({ scheduledFor: "2026-11-27T09:00:00Z" })], { need: "week" }, null, now, paris)).toEqual([]);
  });
});

describe("filterItems", () => {
  const items = [
    item({ id: "1", channel: "INSTAGRAM_POST", status: "AWAITING_APPROVAL", scheduledFor: soon, owner: { id: "me", name: "Me" }, campaignId: "c1" }),
    item({ id: "2", channel: "FACEBOOK_POST", status: "PUBLISHED", scheduledFor: soon, owner: null }),
    item({ id: "3", channel: "INSTAGRAM_POST", status: "PLANNED", scheduledFor: far, campaignId: "c2" }),
    item({ id: "4", status: "BLOCKED", scheduledFor: past, owner: { id: "other", name: null } }),
    item({ id: "5", status: "APPROVED", scheduledFor: past, owner: { id: "me", name: "Me" } }),
  ];
  const ids = (f: Parameters<typeof filterItems>[1]) => filterItems(items, f, "me", now).map((i) => i.id);
  it("keeps everything with no filter", () => expect(ids({})).toEqual(["1", "2", "3", "4", "5"]));
  it("filters by channel, status group and campaign", () => {
    expect(ids({ channel: "FACEBOOK_POST" })).toEqual(["2"]);
    expect(ids({ status: "awaiting" })).toEqual(["1"]);
    expect(ids({ campaignId: "c2" })).toEqual(["3"]);
  });
  it("filters by owner, treating a missing owner as unassigned", () => {
    expect(ids({ owner: "me" })).toEqual(["1", "5"]);
    expect(ids({ owner: "none" })).toEqual(["2", "3"]);
  });
  it("filters by need", () => {
    expect(ids({ need: "overdue" })).toEqual(["5"]);
    expect(ids({ need: "blocked" })).toEqual(["4"]);
    expect(ids({ need: "week" })).toEqual(["1"]);
  });
  it("need=overdue keeps an open by-hand story past its time and leaves out a closed one", () => {
    const stories = [item({ id: "s1", status: "SCHEDULED", byHand: true, scheduledFor: past }), item({ id: "s2", status: "PUBLISHED", byHand: true, scheduledFor: past })];
    expect(filterItems(stories, { need: "overdue" }, "me", now).map((i) => i.id)).toEqual(["s1"]);
  });
  it("keeps everything for owner me when me is unknown", () => expect(filterItems(items, { owner: "me" }, null, now).map((i) => i.id)).toEqual(["1", "2", "3", "4", "5"]));
  it("a reel made for Facebook too shows under both", () => {
    const reels = [item({ id: "r1", channel: "INSTAGRAM_REEL", brief: { alsoFacebook: true } }), item({ id: "r2", channel: "INSTAGRAM_REEL", brief: {} })];
    const under = (channel: string) => filterItems(reels, { channel }, null, now).map((i) => i.id);
    expect([under("INSTAGRAM_REEL"), under("FACEBOOK_POST"), under("PINTEREST_PIN")]).toEqual([["r1", "r2"], ["r1"], []]);
  });
  it("combines filters", () => expect(ids({ channel: "INSTAGRAM_POST", owner: "none" })).toEqual(["3"]));
});

describe("ownerLabel", () => {
  it("says Unassigned only for posts the Unassigned filter keeps", () => {
    expect(ownerLabel(null)).toBe("Unassigned");
    expect(ownerLabel(undefined)).toBe("Unassigned");
    expect(ownerLabel({ id: "u1", name: "Ann" })).toBe("Ann");
    expect(ownerLabel({ id: "u2", name: null })).toBe("A team member");
    expect(ownerLabel({ id: "u2", name: "" })).toBe("A team member");
  });
});

describe("URL", () => {
  it("round trips", () => {
    const f = { channel: "INSTAGRAM_POST", status: "awaiting", campaignId: "c1", owner: "me", need: "week" } as const;
    expect(filterFromSearch(new URLSearchParams(filterToSearch(f)))).toEqual(f);
  });
  it("withFilter keeps post= and panel= and replaces cf_ params", () => {
    const q = new URLSearchParams(withFilter("?post=p1&panel=content&cf_need=week", { owner: "me" }));
    expect(q.get("post")).toBe("p1");
    expect(q.get("panel")).toBe("content");
    expect(q.get("cf_need")).toBeNull();
    expect(q.get("cf_owner")).toBe("me");
  });
  it("writes nothing for an empty filter and drops unknown values", () => {
    expect(filterToSearch({})).toBe("");
    expect(filterFromSearch(new URLSearchParams("cf_status=nope&cf_owner=x&cf_need=y&cf_channel="))).toEqual({});
  });
  it("ignores a status that is only an object property, so it never reaches the filter", () => {
    for (const status of ["toString", "__proto__", "constructor", "hasOwnProperty"]) expect(filterFromSearch(new URLSearchParams(`cf_status=${status}`))).toEqual({});
  });
  it("counts the filters that are on, leaving out the channel (its pills sit outside Filters)", () => {
    expect(activeFilterCount({})).toBe(0);
    expect(activeFilterCount({ channel: "INSTAGRAM_POST", owner: "me", need: "week" })).toBe(2);
    expect(activeFilterCount({ channel: "instagram" })).toBe(0);
  });
});

describe("channel groups", () => {
  const all = ["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", "INSTAGRAM_REEL", "INSTAGRAM_STORY", "FACEBOOK_POST", "PINTEREST_PIN", "THREADS_POST", "LINKEDIN_POST", "X_POST"];
  const kept = (channel: string) => filterItems(all.map((c) => item({ id: c, channel: c })), { channel }, null, now).map((i) => i.id);

  it("Meta keeps Facebook and every Instagram format, nothing else", () => {
    expect(kept("meta")).toEqual(["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", "INSTAGRAM_REEL", "INSTAGRAM_STORY", "FACEBOOK_POST"]);
  });
  it("Instagram keeps its four formats, not Facebook", () => {
    expect(kept("instagram")).toEqual(["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", "INSTAGRAM_REEL", "INSTAGRAM_STORY"]);
  });
  it("one channel still matches only itself", () => {
    expect(kept("FACEBOOK_POST")).toEqual(["FACEBOOK_POST"]);
    expect(channelsOf("X_POST")).toEqual(["X_POST"]);
  });
  it("a group survives the URL, an unknown channel is dropped", () => {
    expect(filterFromSearch(new URLSearchParams(filterToSearch({ channel: "meta" })))).toEqual({ channel: "meta" });
    expect(filterFromSearch(new URLSearchParams("cf_channel=LINKEDIN_POST"))).toEqual({ channel: "LINKEDIN_POST" });
    expect(filterFromSearch(new URLSearchParams("cf_channel=Meta"))).toEqual({});
    expect(filterFromSearch(new URLSearchParams("cf_channel=%3Cb%3E"))).toEqual({});
  });
});

describe("channelOptions", () => {
  it("lists the groups a present channel belongs to first, then the channels", () => {
    expect(channelOptions(["FACEBOOK_POST", "PINTEREST_PIN"])).toEqual(["meta", "facebook", "FACEBOOK_POST", "PINTEREST_PIN"]);
    expect(channelOptions(["INSTAGRAM_REEL"])).toEqual(["meta", "instagram", "INSTAGRAM_REEL"]);
    expect(channelOptions(["PINTEREST_PIN"])).toEqual(["PINTEREST_PIN"]);
  });
  it("keeps the current value listed when no post has it, once", () => {
    expect(channelOptions(["PINTEREST_PIN"], "LINKEDIN_POST")).toEqual(["PINTEREST_PIN", "LINKEDIN_POST"]);
    expect(channelOptions(["PINTEREST_PIN"], "instagram")).toEqual(["instagram", "PINTEREST_PIN"]);
    expect(channelOptions(["PINTEREST_PIN"], "PINTEREST_PIN")).toEqual(["PINTEREST_PIN"]);
  });
});

describe("calendarHref", () => {
  it("is the calendar with the filter and the open post, always on this site", () => {
    expect(calendarHref({})).toBe("/calendar");
    expect(calendarHref({ need: undefined })).toBe("/calendar");
    expect(calendarHref({ need: "week" })).toBe("/calendar?cf_need=week");
    expect(calendarHref({ channel: "meta", status: "awaiting" })).toBe("/calendar?cf_channel=meta&cf_status=awaiting");
    expect(calendarHref({ channel: "instagram" }, "p 1&x")).toBe("/calendar?cf_channel=instagram&post=p+1%26x");
  });
});

describe("channel names", () => {
  it("names every ContentChannel (server enum), so each can be filtered by URL, and the groups hold only those", () => {
    const enumValues = ["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", "INSTAGRAM_REEL", "INSTAGRAM_STORY", "FACEBOOK_POST", "PINTEREST_PIN", "THREADS_POST", "LINKEDIN_POST", "X_POST", "YOUTUBE_VIDEO", "FACEBOOK_REEL", "FACEBOOK_STORY"];
    expect(Object.keys(CHANNEL_LABEL).sort()).toEqual([...enumValues].sort());
    for (const members of Object.values(CHANNEL_GROUPS)) for (const c of members) expect(enumValues).toContain(c);
  });
});

describe("product and stage filters", () => {
  it("round-trip through cf_product (comma-joined ids) and cf_stage, with the other filters", () => {
    const f = { channel: "instagram", product: ["p1", "p2"], stage: "brief" as const, owner: "me" as const };
    expect(filterToSearch(f)).toBe("cf_channel=instagram&cf_owner=me&cf_product=p1%2Cp2&cf_stage=brief");
    expect(filterFromSearch(new URLSearchParams(filterToSearch(f)))).toEqual(f);
    expect(calendarHref({ product: ["p1"] })).toBe("/calendar?cf_product=p1");
    expect(activeFilterCount(f)).toBe(3);
  });
  it("an empty product list is no filter, and bad values are dropped", () => {
    expect(filterToSearch({ product: [] })).toBe("");
    expect(activeFilterCount({ product: [] })).toBe(0);
    expect(filterFromSearch(new URLSearchParams("cf_product=,%20,&cf_stage=nope"))).toEqual({});
    expect(filterFromSearch(new URLSearchParams("cf_stage=__proto__"))).toEqual({});
    expect(filterFromSearch(new URLSearchParams("cf_product=a,a,b, ,c"))).toEqual({ product: ["a", "b", "c"] });
    // At most 5 products, and only id-shaped ones.
    expect(filterFromSearch(new URLSearchParams("cf_product=a,b,c,d,e,f"))).toEqual({ product: ["a", "b", "c", "d", "e"] });
    expect(filterFromSearch(new URLSearchParams("cf_product=a%20b,c"))).toEqual({ product: ["c"] });
  });
  it("withFilter replaces cf_product and cf_stage too", () => {
    const q = new URLSearchParams(withFilter("?post=p&cf_product=x&cf_stage=brief", { owner: "none" }));
    expect([...q.keys()].sort()).toEqual(["cf_owner", "post"]);
  });
  it("filterItems keeps posts naming any chosen product, and posts at the stage", () => {
    const a = item({ id: "a", productIds: ["p1"] }), b = item({ id: "b", productIds: ["p2", "p3"] }), c = item({ id: "c" });
    expect(filterItems([a, b, c], { product: ["p3", "p9"] }, null, now).map((i) => i.id)).toEqual(["b"]);
    expect(filterItems([a, b, c], { product: [] }, null, now).map((i) => i.id)).toEqual(["a", "b", "c"]);
    const d = item({ id: "d", status: "DRAFT_REVIEW", latest: { check: { overall: "BLOCKER" } } }), e = item({ id: "e", status: "AWAITING_APPROVAL" });
    expect(filterItems([a, d, e], { stage: "planned" }, null, now).map((i) => i.id)).toEqual(["a"]);
    expect(filterItems([a, d, e], { stage: "attention" }, null, now).map((i) => i.id)).toEqual(["d"]);
    expect(filterItems([a, d, e], { stage: "awaiting" }, null, now).map((i) => i.id)).toEqual(["e"]);
  });
});

describe("localFilter", () => {
  it("leaves the product test to the server once it applied it (it matches every variant), else keeps it", () => {
    const f = { product: ["oak-natural"], stage: "planned" as const };
    // The server sent a sibling variant's post for the picked one: kept.
    const sibling = item({ id: "s", productIds: ["oak-black"] });
    expect(filterItems([sibling], localFilter(f, { filterProducts: [] }), null, now).map((i) => i.id)).toEqual(["s"]);
    expect(localFilter(f, { filterProducts: [] })).toEqual({ stage: "planned" });
    // The window's posts (no answer yet) or an older server that ignored ?product=: tested here.
    expect(localFilter(f, null)).toEqual(f);
    expect(localFilter(f, {})).toEqual(f);
  });
});

describe("calendar-filter stays importable by server components", () => {
  it("imports no module with React hooks (app/(shell)/page.tsx reaches it through workspace-view)", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("lib/calendar-filter.ts", "utf8")).not.toContain("@/lib/data-api");
  });
});

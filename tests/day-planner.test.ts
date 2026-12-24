import { afterEach, describe, expect, it, vi } from "vitest";
import { asideText, channelPlans, comingPosts, coversDay, dayWords, draftsToDate, goneBy, plannedPosts, platformsOf, postsToCopy } from "@/lib/day-planner";
import { startRows } from "@/lib/idea-plan";
import { channelStates } from "@/lib/social-channels";
import type { IdeaPlanStart } from "@/shared";

const post = (id: string, scheduledFor: string | null, status = "APPROVED", channel = "X_POST", brief: unknown = null) => ({ id, channel, status, scheduledFor, brief });

const NOW = new Date("2026-12-18T12:00:00Z");

describe("a day in words, what is behind and what comes", () => {
  const posts = [post("out", "2026-12-18T08:00:00Z", "PUBLISHED"), post("late", "2026-12-17T09:00:00Z", "AWAITING_APPROVAL"), post("far", "2027-01-02T09:00:00Z", "SCHEDULED"), post("soon", "2026-12-18T18:00:00Z"), post("no", "2026-12-17T09:00:00Z", "REJECTED"), post("undated", null)];
  it("says what is out, missed and still to go", () => {
    expect(dayWords(posts.slice(0, 5), NOW)).toBe("1 published, 1 missed, 1 scheduled, 1 approved, 1 rejected");
    expect(dayWords([], NOW)).toBe("");
  });
  it("keeps the two apart, each nearest first, and never a rejected or undated post", () => {
    expect(goneBy(posts, NOW).map((p) => p.id)).toEqual(["out", "late"]);
    expect(comingPosts(posts, NOW).map((p) => p.id)).toEqual(["soon", "far"]);
    expect(comingPosts(posts, NOW, "instagram")).toEqual([]);
  });
  it("follows the channel filter", () => {
    const posts = [post("a", "2026-12-16T09:00:00Z", "APPROVED", "INSTAGRAM_STORY"), post("b", "2026-12-16T09:00:00Z")];
    expect(plannedPosts(posts, "instagram").map((p) => p.id)).toEqual(["a"]);
    expect(platformsOf("meta").sort()).toEqual(["facebook", "instagram"]);
    expect(platformsOf("X_POST")).toEqual(["x"]);
  });
});

describe("what can fill a day", () => {
  it("drafts: without a date and not final, the ones nearest to going out first", () => {
    const posts = [post("p", null, "PLANNED"), post("x", null, "BLOCKED"), ...["PUBLISHED", "REVIEWED", "REJECTED", "CANCELLED"].map((s) => post(s, null, s)), post("w", null, "AWAITING_APPROVAL"), post("a", null), post("dated", "2026-12-16T09:00:00Z")];
    expect(draftsToDate(posts).map((p) => p.id)).toEqual(["a", "w", "p", "x"]);
    expect(draftsToDate(posts, "instagram")).toEqual([]);
  });
  afterEach(() => void vi.useRealTimers());
  it("posts to copy: published first, then what didn't go out, newest first, then those to come, posts made together once", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
    const g = { group: "g" };
    const posts = [post("later", "2026-12-30T09:00:00Z"), post("old", "2026-12-01T09:00:00Z", "PUBLISHED"), post("new", "2026-12-10T09:00:00Z", "PUBLISHED", "X_POST", g), post("twin", "2026-12-09T09:00:00Z", "PUBLISHED", "THREADS_POST", g), post("late", "2026-12-12T09:00:00Z"), post("undated", null), post("no", "2026-12-02T09:00:00Z", "PLANNED")];
    const can = (p: { id: string }) => p.id !== "no";
    expect(postsToCopy(posts, can).map((p) => p.id)).toEqual(["new", "old", "late", "later"]);
  });
});

describe("the channels", () => {
  const conns = { list: [{ id: "p", provider: "PINTEREST", status: "ACTIVE", accountName: "Oak", accountRef: null }, { id: "t", provider: "THREADS", status: "ERROR", accountName: "Oak", accountRef: null }], names: new Map<string, string>() } as never;
  it("come from the connections; needs a person first, then nothing planned, then the rest", () => {
    const states = channelStates(["instagram", "facebook", "PINTEREST_PIN", "THREADS_POST", "LINKEDIN_POST", "X_POST"], conns);
    expect(Object.fromEntries(states.map((s) => [s.filter, s.kind]))).toEqual({ instagram: "none", facebook: "none", PINTEREST_PIN: "connected", THREADS_POST: "reconnect", LINKEDIN_POST: "manual", X_POST: "manual" });
    const coming = [post("i", "2026-12-20T09:00:00Z", "APPROVED", "INSTAGRAM_POST"), post("p1", "2026-12-21T09:00:00Z", "APPROVED", "PINTEREST_PIN"), post("p2", "2026-12-22T09:00:00Z", "APPROVED", "PINTEREST_PIN")];
    const plans = channelPlans(states, coming);
    expect(plans.map((p) => p.filter)).toEqual(["instagram", "THREADS_POST", "facebook", "LINKEDIN_POST", "X_POST", "PINTEREST_PIN"]);
    expect(plans.at(-1)).toMatchObject({ planned: 2, next: { id: "p1" } });
    expect(channelPlans(states, coming, "PINTEREST_PIN").map((p) => p.filter)).toEqual(["PINTEREST_PIN"]);
  });
});

describe("an idea's window", () => {
  it("covers the day only from what is stored, in the business's zone", () => {
    const w = { windowStartsAt: "2026-12-25T23:30:00Z", windowEndsAt: "2027-01-01T22:00:00Z" };
    expect([ "2026-12-25", "2026-12-26", "2027-01-01", "2027-01-02"].map((d) => coversDay(w, d, "Europe/Paris"))).toEqual([false, true, true, false]);
    expect(coversDay({}, "2026-12-26", "Europe/Paris")).toBe(false);
  });
});

describe("posts that don't count", () => {
  it("are said in words", () => {
    expect(asideText([post("a", null, "REJECTED"), post("b", null, "CANCELLED"), post("c", null, "REJECTED"), post("d", null)])).toBe("2 rejected, 1 cancelled");
    expect(asideText([post("d", null)])).toBe("");
  });
});

describe("Plan post from a day", () => {
  const s = { idea: { id: "i", title: "Oak", angle: "" }, timeZone: "Europe/Paris", posts: [], channels: [{ channel: "FACEBOOK_POST", suggested: true, accounts: [], next: "2099-05-01T07:00:00.000Z" }] } as unknown as IdeaPlanStart;
  it("starts every channel on it, and on the next free day without one or once it is over", () => {
    expect(startRows(s, "Europe/Paris", "2099-06-10")[0]).toMatchObject({ wall: "2099-06-10T10:00", at: "2099-06-10T08:00:00.000Z" });
    for (const day of [undefined, "2020-01-01"]) expect(startRows(s, "Europe/Paris", day)[0]!.at).toBe("2099-05-01T07:00:00.000Z");
  });
});

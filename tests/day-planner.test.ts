import { afterEach, describe, expect, it, vi } from "vitest";
import { asideText, draftsToDate, plannedPosts, platformsOf, postsToCopy, weekOf, weekPlan } from "@/lib/day-planner";
import { startRows } from "@/lib/idea-plan";
import type { IdeaPlanStart } from "@/shared";

const post = (id: string, scheduledFor: string | null, status = "APPROVED", channel = "X_POST", brief: unknown = null) => ({ id, channel, status, scheduledFor, brief });

describe("the day's week", () => {
  it("runs Monday to Sunday, over a month's edge", () => {
    expect(weekOf("2026-12-31")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weekOf("2026-12-20")[0]).toBe("2026-12-14");
    expect(weekOf("2026-12-14")[0]).toBe("2026-12-14");
  });
  it("counts what is planned, on the business's days, without rejected and cancelled posts", () => {
    const posts = [post("a", "2026-12-16T20:00:00Z"), post("b", "2026-12-18T09:00:00Z", "PUBLISHED"), post("c", "2026-12-18T09:00:00Z", "REJECTED"), post("d", "2026-12-18T09:00:00Z", "CANCELLED"), post("e", null), post("f", "2026-12-21T09:00:00Z")];
    const w = weekPlan(plannedPosts(posts), weekOf("2026-12-17"), "Asia/Kolkata");
    expect(w).toMatchObject({ total: 2, onDays: 2, published: 1 });
    expect(w.days.map((d) => d.count)).toEqual([0, 0, 0, 1, 1, 0, 0]);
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
  it("posts to copy: only of a date that has passed, published first, newest first, posts made together once", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
    const g = { group: "g" };
    const posts = [post("later", "2026-12-30T09:00:00Z"), post("old", "2026-12-01T09:00:00Z", "PUBLISHED"), post("new", "2026-12-10T09:00:00Z", "PUBLISHED", "X_POST", g), post("twin", "2026-12-09T09:00:00Z", "PUBLISHED", "THREADS_POST", g), post("late", "2026-12-12T09:00:00Z"), post("undated", null), post("no", "2026-12-02T09:00:00Z", "PLANNED")];
    const can = (p: { id: string }) => p.id !== "no";
    expect(postsToCopy(posts, can).map((p) => p.id)).toEqual(["new", "old", "late"]);
    expect(postsToCopy(posts, can, undefined, 1)).toHaveLength(1);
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

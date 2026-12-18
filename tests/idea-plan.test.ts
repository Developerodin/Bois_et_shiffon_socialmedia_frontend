import { describe, expect, it } from "vitest";
import { fromIdeaTitle, madeAsAsked, needsPage, planRequest, rowPast, rowsChanged, showIn, startRows, typeWall, withAccounts, type PlanRow } from "@/lib/idea-plan";
import { agentHref, postAgentHref } from "@/lib/workspace-view";
import type { IdeaPlanStart } from "@/shared";

const channel = (c: string, suggested: boolean, accounts: string[], next: string | null = "2026-12-17T09:00:00.000Z") => ({ channel: c, suggested, accounts: accounts.map((id) => ({ connectionId: id, name: id })), next });
const start = (channels: unknown[]): IdeaPlanStart => ({ idea: { id: "i", title: "Oak care", angle: "" }, timeZone: "Europe/Paris", channels, posts: [] }) as IdeaPlanStart;
const s = start([channel("INSTAGRAM_POST", false, ["ig"]), channel("INSTAGRAM_REEL", true, ["ig"]), channel("FACEBOOK_POST", true, ["fb1", "fb2"]), channel("PINTEREST_PIN", true, []), channel("X_POST", false, [], null)]);

describe("the Plan post window's rows", () => {
  it("puts Scout's channels first and ticks only those with an account, never a reel", () => {
    const rows = startRows(s, "Europe/Paris");
    expect(rows.map((r) => r.channel)).toEqual(["INSTAGRAM_REEL", "FACEBOOK_POST", "PINTEREST_PIN", "INSTAGRAM_POST", "X_POST"]);
    expect(rows.filter((r) => r.on).map((r) => r.channel)).toEqual(["FACEBOOK_POST"]);
    expect(rows[1]).toMatchObject({ connectionId: "fb1", wall: "2026-12-17T10:00", at: "2026-12-17T09:00:00.000Z" });
    expect(rows[4]).toMatchObject({ connectionId: null, wall: "", at: null });
  });

  it("sends the instant typed, on both sides of a clock change", () => {
    const row = startRows(s, "Europe/Paris")[1]!;
    expect(typeWall(row, "2027-03-27T10:00", "Europe/Paris").at).toBe("2027-03-27T09:00:00.000Z");
    expect(typeWall(row, "2027-03-29T10:00", "Europe/Paris").at).toBe("2027-03-29T08:00:00.000Z");
    expect(typeWall(row, "2027-03-28T02:30", "Europe/Paris").at).toBeNull(); // the hour the clocks skip
    expect(typeWall(row, "", "Europe/Paris").at).toBeNull();
  });

  it("shows the same instants in another zone, the repeated hour too, and that is not a change", () => {
    const at = "2026-10-25T00:30:00.000Z"; // the first 02:30 in Paris that night
    const rows: PlanRow[] = [{ channel: "FACEBOOK_POST", on: true, connectionId: "fb1", wall: "2026-10-25T02:30", at }];
    const there = showIn(rows, "Asia/Kolkata");
    expect(there[0]).toMatchObject({ wall: "2026-10-25T06:00", at });
    expect(showIn(there, "Europe/Paris")[0]).toEqual(rows[0]);
    expect(rowsChanged(there, rows)).toBe(false);
    expect(rowsChanged([{ ...rows[0]!, on: false }], rows)).toBe(true);
  });

  it("reads an hour the clocks skip again in the zone chosen next, where it is a real one", () => {
    const row = typeWall({ channel: "FACEBOOK_POST", on: true, connectionId: "fb1", wall: "", at: null }, "2027-03-28T02:30", "Europe/Paris");
    expect(row.at).toBeNull();
    expect(showIn([row], "Asia/Kolkata")[0]).toMatchObject({ wall: "2027-03-28T02:30", at: "2027-03-27T21:00:00.000Z" });
  });

  it("asks for the ticked channels only, and knows a time that has passed", () => {
    expect(planRequest("r-12345678", startRows(s, "Europe/Paris"))).toEqual({ requestId: "r-12345678", posts: [{ channel: "FACEBOOK_POST", connectionId: "fb1", scheduledFor: "2026-12-17T09:00:00.000Z" }] });
    const row = startRows(s, "Europe/Paris")[1]!;
    expect(rowPast(row, Date.parse("2026-12-17T09:00:00Z"))).toBe(true);
    expect(rowPast(row, Date.parse("2026-12-17T08:59:00Z"))).toBe(false);
  });

  it("keeps the choices when an account went, with the first one left", () => {
    const rows = startRows(s, "Europe/Paris").map((r) => (r.channel === "FACEBOOK_POST" ? { ...r, connectionId: "fb2" } : r));
    expect(withAccounts(rows, s).find((r) => r.channel === "FACEBOOK_POST")!.connectionId).toBe("fb2");
    expect(withAccounts(rows, start([channel("FACEBOOK_POST", true, ["fb1"])])).find((r) => r.channel === "FACEBOOK_POST")!.connectionId).toBe("fb1");
  });

  it("fills in the one LinkedIn Page, and leaves several, or one in place of a gone one, to the person", () => {
    const li = (...pages: string[]) => start([channel("LINKEDIN_POST", true, pages)]);
    const row = (st: IdeaPlanStart) => startRows(st, "Europe/Paris")[0]!;
    expect(row(li("a"))).toMatchObject({ on: true, connectionId: "a" });
    expect(needsPage(row(li("a")), li("a"))).toBe(false);
    expect(row(li("a", "b"))).toMatchObject({ on: true, connectionId: null });
    expect(needsPage(row(li("a", "b")), li("a", "b"))).toBe(true);
    const [left] = withAccounts([{ ...row(li("a", "b")), connectionId: "b" }], li("a"));
    expect(left!.connectionId).toBeNull();
    expect(needsPage(left!, li("a"))).toBe(true);
    expect(needsPage(row(li()), li())).toBe(false); // by hand, or its Page is broken: planned without one
    expect(needsPage({ ...left!, on: false }, li("a"))).toBe(false);
  });

  it("tells the first try's posts from the ones asked for now", () => {
    const made = [{ id: "p", title: "t", channel: "FACEBOOK_POST", status: "PLANNED", scheduledFor: "2026-12-17T09:00:00.000Z" }] as never;
    expect(madeAsAsked([{ channel: "FACEBOOK_POST", connectionId: "fb1", scheduledFor: "2026-12-17T09:00:00Z" }], made)).toBe(true);
    expect(madeAsAsked([{ channel: "FACEBOOK_POST", connectionId: "fb1", scheduledFor: "2026-12-18T09:00:00Z" }], made)).toBe(false);
  });
});

describe("naming a post's idea", () => {
  it("only where it has one, and not the post's own title", () => {
    expect(fromIdeaTitle({ title: "Post", opportunity: { title: "Oak care" } })).toBe("Oak care");
    expect(fromIdeaTitle({ title: "Oak care ", opportunity: { title: "oak care" } })).toBeNull();
    expect(fromIdeaTitle({ title: "Post", opportunity: null })).toBeNull();
  });
});

describe("agentHref", () => {
  it("opens on this page when it has a peek, keeping its filters, else a post agent on the calendar and the rest on the Overview", () => {
    expect(agentHref("/calendar", "?cf_ch=x&peek=ideas", "planner")).toBe("/calendar?cf_ch=x&agent=planner");
    for (const key of ["scout", "planner", "brief", "creator", "quality"]) expect(agentHref("/", "?panel=home", key)).toBe(`/calendar?agent=${key}`);
    expect(agentHref("/ads", "?x=1", "planner")).toBe("/calendar?agent=planner");
    expect(agentHref("/", "", "analyst")).toBe("/?agent=analyst");
    expect(agentHref("/ads", "?x=1", "seo")).toBe("/?agent=seo");
    expect(postAgentHref(["brief"])).toBeNull();
  });
});

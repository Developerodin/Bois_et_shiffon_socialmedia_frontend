import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// The post view PostDateRow reads (the brand's zone and the date rules): answered ({}: the rules follow the status) unless
// a test says it hasn't been yet (null).
const view = vi.hoisted(() => ({ data: {} as unknown }));
vi.mock("@/components/workspace/use-job", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/workspace/use-job")>()),
  useJob: () => ({ data: view.data, failed: false, slow: false, status: null, reload: async () => {} }),
}));
// The viewer's zone, pinned so a render reads the same on any machine: Kolkata, as the brand's in the row tests.
vi.mock("@/lib/zoned-time", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/zoned-time")>()),
  browserZone: () => "Asia/Kolkata",
}));
import { approvalSummary, dateText, DateTimeField, PAST_DATE_HINT, PostDateRow, rowDateProblem, wallProblem, withDate, withTime } from "@/components/workspace/post-date-field";
import { typedTime } from "@/lib/time-input";
import { postDateText } from "@/components/shell/notification-item";
import { checkWall, instantOf, savedText, wallIn, wallText, zoneLabel, zoneShort } from "@/lib/zoned-time";
import type { NotificationDto } from "@/shared";

describe("zoned wall times", () => {
  it("turns a Paris wall time into its UTC instant and back, across the DST change", () => {
    expect(instantOf("2026-12-09T10:00", "Europe/Paris")?.toISOString()).toBe("2026-12-09T09:00:00.000Z");
    expect(instantOf("2026-07-09T10:00", "Europe/Paris")?.toISOString()).toBe("2026-07-09T08:00:00.000Z");
    expect(wallIn(new Date("2026-12-09T09:00:00Z"), "Europe/Paris")).toBe("2026-12-09T10:00");
    expect(wallIn(new Date("2026-12-09T09:00:00Z"), "Asia/Kolkata")).toBe("2026-12-09T14:30");
  });
  it("refuses a time the clocks skip and a malformed value", () => {
    expect(instantOf("2026-03-29T02:30", "Europe/Paris")).toBeNull();
    expect(instantOf("2026-03-29T03:30", "Europe/Paris")?.toISOString()).toBe("2026-03-29T01:30:00.000Z");
    expect(instantOf("tomorrow", "Europe/Paris")).toBeNull();
  });
  it("Asia/Kolkata: 14:30 is 09:00Z, the instant the server stores as sent (no DST, so no time is a gap)", () => {
    expect(instantOf("2026-12-03T14:30", "Asia/Kolkata")?.toISOString()).toBe("2026-12-03T09:00:00.000Z");
    expect(instantOf("2026-03-29T02:30", "Asia/Kolkata")?.toISOString()).toBe("2026-03-28T21:00:00.000Z");
    expect(instantOf("2026-12-03T14:30", "Europe/Paris")?.toISOString()).toBe("2026-12-03T13:30:00.000Z");
  });
  it("tells a malformed or impossible date from a DST gap", () => {
    expect(checkWall("202222-02-22T14:22", "Asia/Kolkata")).toEqual({ ok: false, reason: "invalid" });
    expect(checkWall("1999-12-31T10:00", "Asia/Kolkata")).toEqual({ ok: false, reason: "invalid" });
    expect(checkWall("2101-01-01T10:00", "Asia/Kolkata")).toEqual({ ok: false, reason: "invalid" });
    expect(checkWall("2026-13-01T10:00", "Asia/Kolkata")).toEqual({ ok: false, reason: "invalid" });
    expect(checkWall("2026-02-30T10:00", "Asia/Kolkata")).toEqual({ ok: false, reason: "invalid" });
    expect(checkWall("2026-04-31T10:00", "Europe/Paris")).toEqual({ ok: false, reason: "invalid" });
    expect(checkWall("2026-02-10T24:00", "Europe/Paris")).toEqual({ ok: false, reason: "invalid" });
    expect(checkWall("2026-03-29T02:30", "Europe/Paris")).toEqual({ ok: false, reason: "gap" });
    expect(wallProblem("202222-02-22T14:22", "Asia/Kolkata")).toBe("Enter a valid date.");
    expect(wallProblem("2026-03-29T02:30", "Europe/Paris")).toMatch(/clocks change/);
    expect(wallProblem("2026-12-03T14:30", "Asia/Kolkata")).toBeNull();
  });
  it("the fall-back hour (02:30 happens twice in Paris on 25 Oct) takes the later one, never refused", () => {
    expect(instantOf("2026-10-25T02:30", "Europe/Paris")?.toISOString()).toBe("2026-10-25T01:30:00.000Z");
  });
  it("round trips a valid wall time; no date stays no date", () => {
    const at = instantOf("2026-12-03T14:30", "Asia/Kolkata")!;
    expect(wallIn(at, "Asia/Kolkata")).toBe("2026-12-03T14:30");
    expect(dateText(null, "Asia/Kolkata")).toBe("No date");
  });
  it("the same wall time in the brand's zone and the browser's names different instants", () => {
    const brand = instantOf("2026-12-03T14:30", "Europe/Paris")!;
    const browser = instantOf("2026-12-03T14:30", "Asia/Kolkata")!;
    expect(brand.getTime() - browser.getTime()).toBe(4.5 * 3600_000);
    expect(wallIn(brand, "Asia/Kolkata")).toBe("2026-12-03T19:00");
  });
  it("names the zone with its offset at that date, and reads the date back in words", () => {
    expect(zoneLabel("Asia/Kolkata", new Date("2026-12-03T09:00:00Z"))).toBe("Asia/Kolkata (UTC+05:30)");
    expect(zoneLabel("Europe/Paris", new Date("2026-07-03T09:00:00Z"))).toBe("Europe/Paris (UTC+02:00)");
    expect(zoneLabel("UTC", new Date("2026-07-03T09:00:00Z"))).toBe("UTC (UTC+00:00)");
    expect(zoneLabel("Asia/Calcutta", new Date("2026-12-03T09:00:00Z"))).toBe("Asia/Kolkata (UTC+05:30)");
    expect(wallText("2026-12-03T14:30")).toBe("Thu 3 December 2026, 14:30");
    expect(zoneShort("Asia/Kolkata")).toBe("IST");
    expect(zoneShort("Asia/Tokyo")).toBe("UTC+09:00");
    expect(savedText("2026-12-03T09:00:00.000Z", "Asia/Kolkata")).toBe("Thu, 3 Dec 2026 · 14:30 IST");
    expect(savedText("2026-12-03T13:30:00.000Z", "Europe/Paris")).toBe("Thu, 3 Dec 2026 · 14:30 CET");
  });
});

describe("the split date and time", () => {
  it("a date-only change keeps the time; a first date takes 10:00 or the time picked first", () => {
    expect(withDate("2026-12-03T14:37", "2026-12-09")).toBe("2026-12-09T14:37");
    expect(withDate("", "2026-12-09")).toBe("2026-12-09T10:00");
    expect(withDate("", "2026-12-09", "08:05")).toBe("2026-12-09T08:05");
    expect(withDate("2026-12-03T14:37", "")).toBe("");
  });
  it("a time-only change keeps the date, to the minute; no date yet stays no date", () => {
    expect(withTime("2026-12-03T14:30", "09:07")).toBe("2026-12-03T09:07");
    expect(withTime("", "09:07")).toBe("");
    expect(withTime("2026-12-03T14:30", "")).toBe("2026-12-03T14:30");
  });
  it("a typed 24-hour time, to the minute", () => {
    expect(typedTime("14:30")).toBe("14:30");
    expect(typedTime("9:05")).toBe("09:05");
    expect(typedTime("0905")).toBe("09:05");
    expect([typedTime("23"), typedTime("9")]).toEqual(["23:00", "09:00"]);
    expect(typedTime("24")).toBeNull();
    expect(typedTime("24:00")).toBeNull();
    expect(typedTime("14:6")).toBeNull();
    expect(typedTime("2:30 PM")).toBeNull();
  });
  it("Move refuses a past time; a draft's save allows one (it warns)", () => {
    const now = Date.parse("2026-12-03T09:00:00Z");
    expect(rowDateProblem("2026-12-03T14:00", "Asia/Kolkata", "move", now)).toBe("Pick a time from now on");
    expect(rowDateProblem("2026-12-03T14:31", "Asia/Kolkata", "move", now)).toBeNull();
    expect(rowDateProblem("2026-12-03T14:00", "Asia/Kolkata", "free", now)).toBeNull();
    expect(rowDateProblem("", "Asia/Kolkata", "move", now)).toBe("Pick a date and time.");
    expect(rowDateProblem("", "Asia/Kolkata", "free", now)).toBeNull();
    expect(rowDateProblem("202222-02-22T14:22", "Asia/Kolkata", "free", now)).toBe("Enter a valid date.");
    // A half-typed time reaches the row as typed: Save stays off rather than keeping the last good time.
    expect(rowDateProblem("2026-12-09T25:7", "Asia/Kolkata", "free", now)).toBe("Enter a valid date.");
    expect(rowDateProblem("2026-12-09T", "Asia/Kolkata", "free", now)).toBe("Enter a valid date.");
  });
});

describe("the approver's line", () => {
  it("names the version, date, zone, channel and account", () => {
    const s = approvalSummary(2, { scheduledFor: "2026-12-09T09:00:00Z", date: { timeZone: "Europe/Paris" }, goesOut: { channel: "Instagram", account: "@boisetchiffons" } });
    expect(s).toMatch(/^You're approving v2 to go out .*9.*Dec.*10:00 Paris time on Instagram @boisetchiffons\.$/);
  });
  it("says when there is no date yet, and leaves out an account it doesn't know", () => {
    // Approved anyway: nothing is booked, so no date is promised.
    expect(approvalSummary(3, { scheduledFor: "2026-12-09T09:00:00Z", goesOut: { channel: "Instagram", account: "@boisetchiffons" } }, undefined, false)).toBe("You're approving v3 to go out on Instagram @boisetchiffons.");
    const li = (account: string | null, provider: string | null = "LINKEDIN") => approvalSummary(3, { scheduledFor: "2026-12-09T09:00:00Z", goesOut: { channel: "LinkedIn", account }, requirements: { provider } });
    expect(li(null)).toMatch(/on LinkedIn\. Someone still has to choose the Page and schedule it\.$/);
    const broken = { requirements: { provider: "LINKEDIN" }, readiness: { blockers: [{ code: "approval" }, { code: "connect" }] } };
    expect(approvalSummary(3, { scheduledFor: "2026-12-09T09:00:00Z", goesOut: { channel: "LinkedIn", account: null }, ...broken })).toMatch(/on LinkedIn\. The LinkedIn account needs reconnecting before it can be scheduled\.$/);
    expect(li("Oak")).toMatch(/on LinkedIn Oak\.$/);
    expect(li(null, null)).toMatch(/on LinkedIn\.$/);
    expect(approvalSummary(3, { scheduledFor: "2026-12-09T09:00:00Z" }, undefined, false)).toBe("You're approving v3.");
    expect(approvalSummary(1, { scheduledFor: null, date: { timeZone: "Europe/Paris" }, goesOut: { channel: "Facebook", account: null } })).toBe("You're approving v1 with no date yet on Facebook.");
  });
  it("a copy nothing publishes on its own says so, and promises no date or account", () => {
    const d = { scheduledFor: "2026-12-09T09:00:00Z", goesOut: { channel: "Facebook", account: null } };
    expect(approvalSummary(1, { ...d, copyFor: { account: null, draftOnly: true, ready: false } })).toBe("You're approving v1. This post is draft only: nothing publishes it on its own.");
    expect(approvalSummary(1, { ...d, copyFor: { account: "Page B", draftOnly: false, ready: false } })).toBe("You're approving v1. This post is for Page B, which needs reconnecting: it won't go out on its own.");
    expect(approvalSummary(1, { goesOut: { channel: "Facebook", account: "Page A" }, copyFor: { account: "Page A", draftOnly: false, ready: true } })).toBe("You're approving v1 with no date yet on Facebook Page A.");
  });
  it("reads No date for an undated post", () => {
    expect(dateText(null, "Europe/Paris")).toBe("No date");
  });
  it("an unreadable stored date shows as one, never as a made-up date", () => {
    expect(dateText("not-a-date", "Europe/Paris")).toBe("Unreadable date");
  });
});

describe("DateTimeField", () => {
  it("shows the zone beside the field and each warning", () => {
    const html = renderToStaticMarkup(createElement(DateTimeField, { id: "d", label: "Date and time", value: "2026-12-09T10:00", onChange: () => undefined, zone: "Europe/Paris", warnings: [PAST_DATE_HINT] }));
    expect(html).toContain('type="date"');
    expect(html).toContain('placeholder="HH:mm"');
    expect(html).toContain('max="2100-12-31"');
    expect(html).toContain('min="2000-01-01"');
    expect(html).toContain('value="2026-12-09"');
    expect(html).toContain('value="10:00"');
    expect(html).toContain("Europe/Paris (UTC+01:00)");
    expect(html).toContain("Wed 9 December 2026, 10:00");
    expect(html).toContain("won&#x27;t go out by itself");
  });
});

describe("DateTimeField bounds", () => {
  it("no date: empty date, the 10:00 default time, no read-back; a later min bounds the date", () => {
    const html = renderToStaticMarkup(createElement(DateTimeField, { id: "d", label: "Date and time", value: "", onChange: () => undefined, zone: "Asia/Kolkata", min: "2026-12-03T14:00" }));
    expect(html).toContain('min="2026-12-03"');
    expect(html).toContain('value="10:00"');
    expect(html).toContain("Asia/Kolkata (UTC+05:30)");
    expect(html).not.toContain("date-confirm");
  });
});

describe("PostDateRow", () => {
  const row = (status: string, perms: string[], scheduledFor: string | null = "2026-12-09T09:00:00Z") =>
    renderToStaticMarkup(createElement(PostDateRow, { base: "/api/v1/workspaces/w/brands/b", id: "p1", status, scheduledFor, perms, onChanged: () => undefined }));
  it("a dated draft: Change and Clear for someone who edits posts", () => {
    const html = row("DRAFT_REVIEW", ["content.create"]);
    expect(html).toContain(">Change<");
    expect(html).toContain(">Clear<");
    expect(html).not.toContain('disabled=""');
  });
  it("an undated draft: Set date, no Clear", () => {
    const html = row("PLANNED", ["content.create"], null);
    expect(html).toContain("No date");
    expect(html).toContain(">Set date<");
    expect(html).not.toContain(">Clear<");
  });
  it("a scheduled post: Move only, for someone who schedules", () => {
    const html = row("SCHEDULED", ["publish.execute"]);
    expect(html).toContain(">Move<");
    expect(html).not.toContain(">Clear<");
    expect(html).not.toContain('disabled=""');
  });
  it("without the permission: the button is disabled and says why", () => {
    expect(row("SCHEDULED", ["content.create"])).toContain("Only people who schedule posts can move a scheduled post.");
    const html = row("APPROVED", ["publish.execute"]);
    expect(html).toContain('disabled=""');
    expect(html).toContain("Only people who edit posts can change the date.");
  });
  it("the Add date form (opens editing): labelled unsaved, Save and Cancel, no Clear for an undated post", () => {
    const html = renderToStaticMarkup(createElement(PostDateRow, { base: "/api/v1/workspaces/w/brands/b", id: "p1", status: "PLANNED", scheduledFor: null, perms: ["content.create"], onChanged: () => undefined, onDone: () => undefined }));
    expect(html).toContain("New date (not saved yet)");
    expect(html).toContain(">Save<");
    expect(html).toContain(">Cancel<");
    expect(html).not.toContain("Clear date");
  });
  it("says the date has passed only for a post that hasn't gone out", () => {
    const past = "2025-12-09T09:00:00Z";
    for (const status of ["PLANNED", "DRAFT_REVIEW", "AWAITING_APPROVAL", "APPROVED", "SCHEDULED", "BLOCKED"]) expect(row(status, [], past), status).toContain("Date passed");
    for (const status of ["PUBLISHED", "REVIEWED", "REJECTED", "CANCELLED"]) expect(row(status, [], past), status).not.toContain("Date passed");
    expect(row("DRAFT_REVIEW", [], "2099-12-09T09:00:00Z")).not.toContain("Date passed");
    expect(row("DRAFT_REVIEW", [], null)).not.toContain("Date passed");
  });
  it("an unreadable stored date shows an error, not a date", () => {
    expect(row("DRAFT_REVIEW", ["content.create"], "garbage")).toContain("Unreadable date");
    expect(row("DRAFT_REVIEW", ["content.create"], "garbage")).not.toContain("Date passed");
  });
  describe("before the post view (and so the brand's zone) is read", () => {
    afterEach(() => {
      view.data = {};
    });
    it("Change waits: a time would be read in the browser's zone", () => {
      view.data = null;
      const html = row("DRAFT_REVIEW", ["content.create"]);
      expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Change</);
      // Clear needs no zone.
      expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Clear</);
    });
    it("the Add date form's Save waits too", () => {
      view.data = null;
      const html = renderToStaticMarkup(createElement(PostDateRow, { base: "/api/v1/workspaces/w/brands/b", id: "p1", status: "PLANNED", scheduledFor: null, perms: ["content.create"], onChanged: () => undefined, onDone: () => undefined }));
      expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Save</);
    });
    it("once read, the brand's zone is the row's", () => {
      view.data = { date: { mode: "free", refusal: null, timeZone: "Asia/Kolkata", history: [] } };
      const html = row("DRAFT_REVIEW", ["content.create"], "2026-12-09T18:45:00Z");
      expect(html).toContain("00:15 Kolkata time");
      expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Change</);
    });
  });
  it("a published post: read-only, with no buttons", () => {
    const html = row("PUBLISHED", ["content.create", "publish.execute"]);
    expect(html).not.toContain("<button");
    expect(html).toContain("This post&#x27;s date is history");
  });
});

describe("the post-date notice", () => {
  const n = (postDate: NotificationDto["postDate"]) => ({ id: "n1", kind: "POST_DATE", count: 1, brandId: "b", taskId: null, taskTitle: null, actor: { id: "u", name: "Harsh", gone: false, client: false }, alert: null, workflow: null, postDate, category: "activity", action: null, readAt: null, createdAt: "2026-12-03T10:00:00Z" }) as NotificationDto;
  it("says who moved it, from when to when, in the zone it was set in, and that the approval holds", () => {
    const text = postDateText(n({ itemId: "p", title: "Oak", op: "move", from: "2026-12-09T09:00:00Z", to: "2026-12-12T13:00:00Z", timeZone: "Europe/Paris" }))!;
    expect(text).toMatch(/^Harsh moved this scheduled post from .*9 Dec.*10:00 to .*12 Dec.*14:00 Paris time\. Approval remains valid\.$/);
  });
  it("adds the viewer's time of the new date when their clock differs", () => {
    const move = n({ itemId: "p", title: "Oak", op: "move", from: "2026-12-09T09:00:00Z", to: "2026-12-12T13:00:00Z", timeZone: "Europe/Paris" });
    expect(postDateText(move, "Asia/Kolkata")).toMatch(/12 Dec.*14:00 Paris time \(18:30 your time\)\. Approval remains valid\.$/);
    expect(postDateText(move, "Europe/Berlin")).toMatch(/14:00 Paris time\. Approval remains valid\.$/);
    const clear = n({ itemId: "p", title: "Oak", op: "clear", from: "2026-12-09T09:00:00Z", to: null, timeZone: "Europe/Paris" });
    expect(postDateText(clear, "Asia/Kolkata")).toMatch(/Paris time \(14:30 your time\)\./);
  });
  it("an older row with no dates falls back", () => {
    expect(postDateText(n(null))).toBeNull();
  });
});

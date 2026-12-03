import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { approvalSummary, dateText, DateTimeField, PAST_DATE_HINT, PostDateRow } from "@/components/workspace/post-date-field";
import { postDateText } from "@/components/shell/notification-item";
import { instantOf, wallIn } from "@/lib/zoned-time";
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
});

describe("the approver's line", () => {
  it("names the version, date, zone, channel and account", () => {
    const s = approvalSummary(2, { scheduledFor: "2026-12-09T09:00:00Z", date: { timeZone: "Europe/Paris" }, goesOut: { channel: "Instagram", account: "@boisetchiffons" } });
    expect(s).toMatch(/^You're approving v2 to go out .*9.*Dec.*10:00 \(Paris time\) on Instagram @boisetchiffons\.$/);
  });
  it("says when there is no date yet, and leaves out an account it doesn't know", () => {
    expect(approvalSummary(1, { scheduledFor: null, date: { timeZone: "Europe/Paris" }, goesOut: { channel: "Facebook", account: null } })).toBe("You're approving v1 with no date yet on Facebook.");
  });
  it("reads No date for an undated post", () => {
    expect(dateText(null, "Europe/Paris")).toBe("No date");
  });
});

describe("DateTimeField", () => {
  it("shows the zone beside the field and each warning", () => {
    const html = renderToStaticMarkup(createElement(DateTimeField, { id: "d", label: "Date and time", value: "2026-12-09T10:00", onChange: () => undefined, zone: "Europe/Paris", warnings: [PAST_DATE_HINT] }));
    expect(html).toContain('type="datetime-local"');
    expect(html).toContain("Paris time");
    expect(html).toContain("won&#x27;t go out by itself");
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
    expect(text).toMatch(/^Harsh moved this scheduled post from .*9 Dec.*10:00 to .*12 Dec.*14:00 \(Paris time\)\. Approval remains valid\.$/);
  });
  it("an older row with no dates falls back", () => {
    expect(postDateText(n(null))).toBeNull();
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));

// Radix renders an open dialog in a portal, which static markup doesn't produce: render its parts in place, open or not.
vi.mock("@/components/ui/dialog", async () => {
  const { createElement: h, Fragment } = await import("react");
  const part = (tag: string) => ({ children, open, role }: { children?: unknown; open?: boolean; role?: string }) =>
    open === false ? null : h(tag, { role }, children as never);
  return { Dialog: part("div"), DialogContent: part("div"), DialogHeader: part("div"), DialogFooter: part("div"), DialogTitle: part("h2"), DialogDescription: part("p"), DialogTrigger: Fragment, DialogClose: Fragment };
});

import { ApiError } from "@/components/settings/api";
import { ReleasePanel } from "@/components/workspace/release-panel";
import { DateChangedDialog, dateChangedOf, plannedNotBooked, publishPrefill } from "@/components/workspace/publish-date";

/**
 * One date (PR-7): the publish form starts on the planned date in the brand's zone, "Planned, not booked" on an approved
 * post nobody booked, the approval line on Approve anyway too, and the dialog for an approval refused over a date change.
 */
const DAY = 86_400_000;
const NOW = Date.parse("2026-12-04T06:00:00Z");

describe("publishPrefill", () => {
  it("is the planned date as a wall time in the brand's zone while it is ahead", () => {
    // 09:00Z is 14:30 in Kolkata and 10:00 in Paris (winter).
    expect(publishPrefill("2026-12-09T09:00:00.000Z", "Asia/Kolkata", NOW)).toBe("2026-12-09T14:30");
    expect(publishPrefill("2026-12-09T09:00:00.000Z", "Europe/Paris", NOW)).toBe("2026-12-09T10:00");
  });
  it("is empty for no date, a past date or an unreadable one", () => {
    expect(publishPrefill(null, "Asia/Kolkata", NOW)).toBe("");
    expect(publishPrefill("2026-12-01T09:00:00.000Z", "Asia/Kolkata", NOW)).toBe("");
    expect(publishPrefill("nope", "Asia/Kolkata", NOW)).toBe("");
  });
});

describe("plannedNotBooked", () => {
  const ahead = new Date(NOW + 3 * DAY).toISOString();
  const base = { approvalValid: true, scheduledFor: ahead, byHand: false, attempts: [] as { status: string }[] };
  it("an approved post with a future date and nothing booked", () => {
    expect(plannedNotBooked("APPROVED", base, NOW)).toBe(true);
  });
  it("not when booked, past, undated, a story due by hand, the approval gone or not approved", () => {
    expect(plannedNotBooked("APPROVED", { ...base, attempts: [{ status: "SCHEDULED" }] }, NOW)).toBe(false);
    expect(plannedNotBooked("APPROVED", { ...base, scheduledFor: new Date(NOW - DAY).toISOString() }, NOW)).toBe(false);
    expect(plannedNotBooked("APPROVED", { ...base, scheduledFor: null }, NOW)).toBe(false);
    expect(plannedNotBooked("APPROVED", { ...base, byHand: true }, NOW)).toBe(false);
    expect(plannedNotBooked("APPROVED", { ...base, approvalValid: false }, NOW)).toBe(false);
    expect(plannedNotBooked("SCHEDULED", base, NOW)).toBe(false);
    expect(plannedNotBooked("AWAITING_APPROVAL", base, NOW)).toBe(false);
  });
});

describe("an approval refused because the date changed", () => {
  const refusal = new ApiError(409, "The post's date changed while you were reviewing it.", "approval.dateChanged", {
    seenScheduledFor: "2026-12-09T09:00:00.000Z", scheduledFor: "2026-12-10T09:00:00.000Z", changedBy: "Harsh", changedAt: "2026-12-04T05:00:00.000Z",
  });
  it("is read from the problem's fields; other errors aren't it", () => {
    expect(dateChangedOf(refusal)).toEqual({ seen: "2026-12-09T09:00:00.000Z", now: "2026-12-10T09:00:00.000Z", by: "Harsh", at: "2026-12-04T05:00:00.000Z" });
    expect(dateChangedOf(new ApiError(409, "A newer draft exists.", "approval.stale"))).toBeNull();
    expect(dateChangedOf(new Error("x"))).toBeNull();
    // Seen undated: the server sends "".
    expect(dateChangedOf(new ApiError(409, "m", "approval.dateChanged", { seenScheduledFor: "", scheduledFor: "2026-12-10T09:00:00.000Z" }))?.seen).toBeNull();
  });

  const dialog = (canOverride: boolean) =>
    renderToStaticMarkup(createElement(DateChangedDialog, {
      change: dateChangedOf(refusal), zone: "Asia/Kolkata", canOverride, onClose: () => {}, onReload: async () => {}, onOverride: async () => {},
    }));
  it("the dialog says what changed, in the brand's zone, and offers Reload; Override only to people who may", () => {
    const html = dialog(true);
    expect(html).toContain("The date changed while you were reviewing");
    expect(html).toContain("Nothing was approved");
    // 09:00Z is 14:30 in Kolkata: the seen and the new date, and who changed it.
    expect(html).toMatch(/You saw<\/dt><dd>[^<]*14:30[^<]*Kolkata/);
    expect(html).toMatch(/It is now<\/dt><dd[^>]*>[^<]*14:30[^<]*Kolkata/);
    expect(html).toContain("Harsh");
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain(">Reload<");
    expect(html).toContain("Approve for the new date");
    const plain = dialog(false);
    expect(plain).toContain(">Reload<");
    expect(plain).not.toContain("Approve for the new date");
    expect(plain).toContain("then approve it");
  });
  it("closed, it renders nothing", () => {
    const html = renderToStaticMarkup(createElement(DateChangedDialog, { change: null, zone: "Asia/Kolkata", canOverride: true, onClose: () => {}, onReload: async () => {}, onOverride: async () => {} }));
    expect(html).toBe("");
  });
});

describe("the panel", () => {
  const ALL = ["content.create", "content.approve", "publish.execute", "rules.approve"];
  const release = (over: object) => ({
    latestVersion: 2, approvalValid: true, approveRefusal: null, byHand: false,
    requirements: { provider: "META", needsImage: false, minImages: 0, maxImages: 1, needsVideo: false, needsBoard: false },
    accounts: [{ id: "c1", displayName: "Page" }], decisions: [], attempts: [], productIssues: [], campaign: null,
    date: { timeZone: "Asia/Kolkata" }, goesOut: { channel: "Facebook", account: "Page" }, ...over,
  });
  const panel = (status: string, perms = ALL) =>
    renderToStaticMarkup(createElement(ReleasePanel, {
      base: "/api/v1/workspaces/w/brands/b", id: "p1", status, version: 2, packageHash: "h2", qualityBlocked: false, perms, onChanged: () => {},
      photos: [], draftBody: { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: [] },
    }));
  const ahead = new Date(Date.now() + 5 * DAY);
  ahead.setUTCHours(9, 0, 0, 0);

  it("an approved post planned ahead: Planned, not booked, and the publish form starts on Schedule at that date in the brand's zone", () => {
    job.data = release({ scheduledFor: ahead.toISOString() });
    const html = panel("APPROVED");
    expect(html).toContain('data-testid="planned-not-booked"');
    expect(html).toContain("not booked yet: schedule it below");
    expect(html).toContain("Kolkata");
    // Prefilled date and 14:30 (09:00Z in Kolkata), Schedule chosen, no "changes the planned date" note for the same time.
    expect(html).toContain(`value="${ahead.toISOString().slice(0, 10)}"`);
    expect(html).toContain('value="14:30"');
    expect(html).toMatch(/value="later"[^>]*checked|checked=""[^>]*value="later"/);
    expect(html).not.toContain("This changes the planned date");
  });

  it("someone who can't publish is told who schedules it", () => {
    job.data = release({ scheduledFor: ahead.toISOString() });
    expect(panel("APPROVED", ["content.approve"])).toContain("someone who can publish needs to schedule it");
  });

  it("undated: no Planned line and the form starts on Now", () => {
    job.data = release({ scheduledFor: null });
    const html = panel("APPROVED");
    expect(html).not.toContain("planned-not-booked");
    expect(html).not.toContain('id="publish-at"');
  });

  it("Approve anyway shows the approval line too", () => {
    job.data = release({
      scheduledFor: ahead.toISOString(),
      productIssues: [{ productId: "p", kind: "availability", message: "Oak is out of stock", refuses: true, overridable: true }],
    });
    const html = panel("APPROVED");
    expect(html).toContain('data-testid="approval-summary"');
    expect(html).toContain("You&#x27;re approving v2 to go out");
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The post view, and the brand's zone (GET .../time-zone; undefined: not read yet).
// `late`: each component's zone read answers only after its first pass (a render-phase update, which the server
// renderer re-runs with the component's state kept): the zone arriving after mount, without a DOM.
const job = vi.hoisted(() => ({ data: null as unknown, zone: undefined as unknown, late: false }));
vi.mock("@/components/workspace/use-job", async () => {
  const { useState } = await import("react");
  const answer = (data: unknown) => ({ data, failed: false, slow: false, reload: async () => {} });
  return {
    JOB_INTERVALS: { publishing: [1000], tasks: [1000] },
    useJob: (url: string) => {
      if (!url.endsWith("/time-zone")) return answer(job.data);
      // eslint-disable-next-line react-hooks/rules-of-hooks -- one URL per call site, so the hook order holds
      const [arrived, setArrived] = useState(!job.late);
      if (!arrived) setArrived(true);
      return answer(arrived ? job.zone : undefined);
    },
  };
});
// The viewer's browser is in Kolkata whatever machine runs this; the brand's zone is set per test.
vi.mock("@/lib/zoned-time", async (orig) => ({ ...(await orig<object>()), browserZone: () => "Asia/Kolkata" }));

// Radix renders an open dialog in a portal, which static markup doesn't produce: render its parts in place, open or not.
vi.mock("@/components/ui/dialog", async () => {
  const { createElement: h, Fragment } = await import("react");
  const part = (tag: string) => ({ children, open, role }: { children?: unknown; open?: boolean; role?: string }) =>
    open === false ? null : h(tag, { role }, children as never);
  return { Dialog: part("div"), DialogContent: part("div"), DialogHeader: part("div"), DialogFooter: part("div"), DialogTitle: part("h2"), DialogDescription: part("p"), DialogTrigger: Fragment, DialogClose: Fragment };
});

import { ApiError } from "@/components/settings/api";
import { ReleasePanel } from "@/components/workspace/release-panel";
import { DateChangedDialog, dateChangedOf, nextPrefill, NO_PREFILL, plannedNotBooked, publishPrefill, sameMinute } from "@/components/workspace/publish-date";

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

describe("the prefill is set once, when the brand's zone is first known", () => {
  const planned = "2026-12-09T09:00:00.000Z";
  it("waits while the zone is read, then takes the planned date in the brand's zone (not the browser's), then holds", () => {
    // Render 1: the zone isn't read yet. Render 2: Paris arrives (the browser is in Kolkata). Render 3: a later answer.
    const pending = nextPrefill(NO_PREFILL, null, planned, NOW);
    expect(pending).toEqual(NO_PREFILL);
    const ready = nextPrefill(pending, "Europe/Paris", planned, NOW);
    expect(ready).toEqual({ done: true, wall: "2026-12-09T10:00" });
    expect(nextPrefill(ready, "Asia/Kolkata", planned, NOW)).toBe(ready);
  });
  it("a past or missing planned date is set as none, and stays none", () => {
    const none = nextPrefill(NO_PREFILL, "Europe/Paris", "2026-12-01T09:00:00.000Z", NOW);
    expect(none).toEqual({ done: true, wall: "" });
    expect(nextPrefill(none, "Europe/Paris", planned, NOW)).toBe(none);
  });
});

describe("sameMinute", () => {
  it("a planned date with seconds is the same minute as the time the form picked", () => {
    expect(sameMinute("2026-12-09T09:00:30.000Z", new Date("2026-12-09T09:00:00.000Z"))).toBe(true);
    expect(sameMinute("2026-12-09T09:00:00.000Z", new Date("2026-12-09T09:01:00.000Z"))).toBe(false);
    expect(sameMinute(null, new Date("2026-12-09T09:00:00.000Z"))).toBe(false);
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
    expect(plannedNotBooked("APPROVED", { ...base, requirements: { provider: null } }, NOW)).toBe(false);
    expect(plannedNotBooked("APPROVED", { ...base, requirements: { provider: "LINKEDIN" } }, NOW)).toBe(true);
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

  const KOLKATA = { timeZone: "Asia/Kolkata", timeZoneSet: true };
  beforeEach(() => {
    job.zone = KOLKATA;
  });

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

  it("a brand zone other than the browser's: the prefill and the Planned line are in the brand's zone, the viewer's time beside", () => {
    job.zone = { timeZone: "Europe/Paris", timeZoneSet: true };
    // The post view names the same zone (the panel reads it first: panelZone, review L2).
    job.data = release({ scheduledFor: ahead.toISOString(), date: { timeZone: "Europe/Paris" } });
    const html = panel("APPROVED");
    // 09:00Z is 10:00 in Paris (winter) and 14:30 in the viewer's Kolkata.
    expect(html).toContain('value="10:00"');
    expect(html).not.toContain('value="14:30"');
    expect(html).toMatch(/Planned for [^<]*10:00 Paris time \(14:30 your time\)/);
    expect(html).toContain("14:30 your time");
    expect(html).not.toContain("This changes the planned date");
  });

  it("the brand zone arriving after mount: the prefill waits for it, so it is the planned date in Paris, not the browser's Kolkata", () => {
    job.late = true;
    job.zone = { timeZone: "Europe/Paris", timeZoneSet: true };
    // A post view without a zone (an older server): the panel waits for the time-zone read.
    job.data = release({ scheduledFor: ahead.toISOString(), date: undefined });
    try {
      const html = panel("APPROVED");
      expect(html).toMatch(/value="later"[^>]*checked|checked=""[^>]*value="later"/);
      expect(html).toContain('value="10:00"');
      expect(html).not.toContain('value="14:30"');
      expect(html).not.toContain("This changes the planned date");
    } finally {
      job.late = false;
    }
  });

  it("the zone not read yet: no prefill, the form starts on Now and no Planned line in a guessed zone", () => {
    job.zone = undefined;
    job.data = release({ scheduledFor: ahead.toISOString(), date: undefined });
    const html = panel("APPROVED");
    expect(html).not.toContain('id="publish-at"');
    expect(html).toMatch(/checked=""[^>]*value="now"|value="now"[^>]*checked/);
    expect(html).not.toContain("planned-not-booked");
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

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { appendPage, popoverPlacement } from "@/components/shell/notification-bell";
import { NotificationItem, dayGroup, filterNotifications, groupByDay, itemText, relativeTime } from "@/components/shell/notification-item";
import { notificationMeta, type NotificationDto } from "@/shared";

const now = new Date(Date.UTC(2026, 11, 3, 14, 0)); // 3 Dec 2026, 14:00 UTC
const at = (d: number, h: number) => new Date(Date.UTC(2026, 11, d, h, 0)).toISOString();
const UTC = { brand: "UTC", viewer: "UTC" };
const dto = (over: Partial<NotificationDto> = {}): NotificationDto => {
  const n = { id: "n1", kind: "TASK_ASSIGNED", count: 1, brandId: "b1", taskId: "t1", taskTitle: "Write the spring post", actor: { id: "u1", name: "Ana", gone: false, client: false }, alert: null, workflow: null, readAt: null, createdAt: at(3, 13), ...over };
  return { ...n, ...notificationMeta(n) };
};
const html = (n: NotificationDto) => renderToStaticMarkup(createElement(NotificationItem, { n, now, zones: UTC, action: n.action, onOpen: () => undefined }));

describe("an approved post that won't go out", () => {
  const said = (publishProblem: object) => itemText(dto({ kind: "PUBLISH_PROBLEM", taskId: null, taskTitle: null, publishProblem: { itemId: "p1", title: "Oak", ...publishProblem } } as never)).title;
  it("its account was disconnected: the server's sentence as it is; a refusal keeps its lead", () => {
    expect(said({ message: "Oak Page was disconnected, so this post won't go out.", cause: "disconnected" })).toBe("Oak Page was disconnected, so this post won't go out.");
    expect(said({ message: "The text is too long" })).toBe("Auto-publish couldn't schedule this post: The text is too long.");
  });
});

it("several publishing problems name their project, one its post", () => {
  const said = (count: number, project?: string) => itemText(dto({ kind: "PUBLISH_PROBLEM", count, taskId: null, taskTitle: null, publishProblem: { itemId: "p1", title: "Oak", message: "m", ...(project ? { project } : {}) } })).description;
  expect([said(2, "Oak & Co"), said(2), said(1)]).toEqual(["Oak & Co", null, "Oak"]);
});

describe("NotificationItem", () => {
  it("unread: the ink dot, a stronger title, a tinted row and 'Unread' for screen readers", () => {
    const out = html(dto());
    expect(out).toContain("data-unread");
    expect(out).toContain("Unread. ");
    expect(out).toContain("font-semibold");
    expect(out).toContain("bg-primary");
    expect(out).toContain("bg-muted");
    expect(out).not.toMatch(/purple|violet/);
  });

  it("read: neutral, no dot, no 'Unread'", () => {
    const out = html(dto({ readAt: at(3, 13) }));
    expect(out).not.toContain("data-unread");
    expect(out).not.toContain("Unread");
    expect(out).not.toContain("rounded-full bg-primary");
  });

  it("is one button with its title, clamped description, time and the server's action, escaping text", () => {
    const out = html(dto({ taskTitle: "<b>Long</b> ".repeat(40) }));
    expect(out.match(/<button/g)).toHaveLength(1);
    expect(out).toContain("Ana assigned you a task");
    expect(out).toContain("line-clamp-2");
    expect(out).toContain("&lt;b&gt;Long");
    expect(out).toContain("1h ago");
    expect(out).toContain("Open task");
  });

  it("shows each category's label for screen readers, and a workflow's context line", () => {
    const input = { productMode: "none" as const, productIds: [], targets: [{ channel: "INSTAGRAM_POST" as const, connectionId: null }] };
    const failed = dto({ kind: "WORKFLOW", taskId: null, taskTitle: null, workflow: { id: "w1", event: "failed", count: 0, stage: "creator", input } });
    expect(failed.category).toBe("error");
    const out = html(failed);
    expect(out).toContain("Error: ");
    expect(out).toContain("View error");
    expect(itemText(failed).context).toBeTruthy();
    expect(html(dto({ kind: "TASK_APPROVED" }))).toContain("Done: ");
  });

  describe("an account problem", () => {
    const problem = { provider: "META_ADS", cause: "meta-payment-due", text: "Payment is due.", place: "META_ADS" as const, since: at(3, 13), attempt: false, until: null, fixedAt: null };
    const notice = (over: Partial<NonNullable<NotificationDto["problem"]>> = {}, rest: Partial<NotificationDto> = {}) =>
      dto({ kind: "ACCOUNT_PROBLEM", taskId: null, taskTitle: null, actor: null, problem: { ...problem, ...over }, ...rest });

    it("names the account, says the server's sentence and leads to where it is fixed", () => {
      expect(itemText(notice(), "UTC", "UTC")).toEqual({ title: "Meta Ads needs attention", description: "Payment is due.", context: null });
      const out = html(notice());
      expect(out).toContain("Action needed: ");
      expect(out).toContain("See what to do");
      expect(itemText(notice({ provider: "SOMETHING_NEW" })).title).toBe("A connection needs attention");
    });

    it("a weekly reminder says since when", () => {
      expect(itemText(notice({ since: new Date(Date.UTC(2026, 10, 26, 13)).toISOString() }), "UTC", "UTC").context).toMatch(/^Since .*26/);
    });

    it("access that ends soon names the day in the brand's zone", () => {
      const n = notice({ cause: "meta-access-ending", text: "Meta's access ends on 20 December.", until: "2026-12-20T23:30:00Z" });
      expect(itemText(n, "UTC", "Europe/Paris").description).toMatch(/21/);
      expect(itemText(n, "UTC", "UTC").description).toMatch(/20/);
    });

    it("a failed attempt and a fixed one say so", () => {
      expect(itemText(notice({ attempt: true })).title).toBe("Meta Ads couldn't be connected");
      const fixed = notice({ fixedAt: at(3, 13) }, { readAt: at(3, 13) });
      expect(itemText(fixed)).toEqual({ title: "Fixed: Meta Ads works again", description: null, context: null });
      expect(html(fixed)).toContain("Done: ");
    });
  });

  it("an alert keeps its server text as the description under a plain title", () => {
    const ad = dto({ kind: "AD_ALERT", taskId: null, taskTitle: null, alert: { kind: "SPEND_UP", text: "Spend up 40% on Spring" } });
    expect(itemText(ad)).toEqual({ title: "Ads alert", description: "Spend up 40% on Spring", context: null });
    expect(html(ad)).toContain("View insights");
  });
});

describe("filters and days", () => {
  const list = [dto({ id: "a" }), dto({ id: "b", readAt: at(3, 9), createdAt: at(2, 22) }), dto({ id: "c", readAt: at(1, 9), createdAt: at(1, 8) })];

  it("All keeps everything, Unread only the unread", () => {
    expect(filterNotifications(list, "all").map((n) => n.id)).toEqual(["a", "b", "c"]);
    expect(filterNotifications(list, "unread").map((n) => n.id)).toEqual(["a"]);
    expect(filterNotifications(list.slice(1), "unread")).toEqual([]);
  });

  it("groups Today, Yesterday and Earlier by the brand's calendar day", () => {
    expect(dayGroup("2026-12-03T00:00:00Z", now, "UTC")).toBe("Today");
    expect(dayGroup("2026-12-02T23:59:00Z", now, "UTC")).toBe("Yesterday");
    expect(dayGroup("2026-12-02T00:00:00Z", now, "UTC")).toBe("Yesterday");
    expect(dayGroup("2026-12-01T23:59:00Z", now, "UTC")).toBe("Earlier");
    expect(groupByDay(list, now, "UTC").map((g) => [g.day, g.items.map((n) => n.id)])).toEqual([["Today", ["a"]], ["Yesterday", ["b"]], ["Earlier", ["c"]]]);
    expect(groupByDay([], now, "UTC")).toEqual([]);
    // Newest first inside a day, read or not.
    const today = [dto({ id: "old", createdAt: at(3, 8) }), dto({ id: "new", readAt: at(3, 13), createdAt: at(3, 13) })];
    expect(groupByDay(today, now, "UTC")[0].items.map((n) => n.id)).toEqual(["new", "old"]);
  });

  it("days are the brand's, not UTC's or the viewer's", () => {
    // 14:00 UTC on 3 Dec is 19:30 in Kolkata and 06:00 in Los Angeles.
    expect(dayGroup("2026-12-02T19:00:00Z", now, "Asia/Kolkata")).toBe("Today"); // 00:30 on 3 Dec there
    expect(dayGroup("2026-12-02T18:00:00Z", now, "Asia/Kolkata")).toBe("Yesterday"); // 23:30 on 2 Dec there
    expect(dayGroup("2026-12-03T07:00:00Z", now, "America/Los_Angeles")).toBe("Yesterday"); // 23:00 on 2 Dec there
    expect(dayGroup("2026-12-01T07:59:00Z", now, "America/Los_Angeles")).toBe("Earlier"); // 23:59 on 30 Nov there
  });

  it("says how long ago in short words", () => {
    expect(relativeTime(new Date(now.getTime() - 20_000).toISOString(), now)).toBe("Just now");
    expect(relativeTime(new Date(now.getTime() - 5 * 60_000).toISOString(), now)).toBe("5m ago");
    expect(relativeTime(new Date(now.getTime() - 3 * 3600_000).toISOString(), now)).toBe("3h ago");
    expect(relativeTime(new Date(now.getTime() - 2 * 86400_000).toISOString(), now)).toBe("2d ago");
  });

  it("past a week, the brand's day", () => {
    expect(relativeTime("2026-11-20T20:00:00Z", now, "UTC")).toMatch(/20/);
    expect(relativeTime("2026-11-20T20:00:00Z", now, "Asia/Kolkata")).toMatch(/21/);
  });
});

describe("popoverPlacement", () => {
  it("sits right-aligned under the bell, 380 wide, at most 560 tall", () => {
    expect(popoverPlacement({ bottom: 56, right: 1400 }, { width: 1440, height: 900 })).toEqual({ position: "fixed", top: 64, right: 40, width: 380, maxHeight: 560 });
  });
  it("stays inside a small viewport, near its edge", () => {
    const p = popoverPlacement({ bottom: 56, right: 700 }, { width: 700, height: 500 });
    expect(p).toMatchObject({ right: 8, width: 380, maxHeight: 428 });
    const left = popoverPlacement({ bottom: 56, right: 100 }, { width: 800, height: 900 });
    expect((left.right as number) + 380).toBeLessThanOrEqual(800 - 8);
  });
});

describe("appendPage", () => {
  it("adds an older page after the list without repeating a notice it holds", () => {
    const a = dto({ id: "a" });
    const b = dto({ id: "b", readAt: at(2, 9) });
    const c = dto({ id: "c", readAt: at(1, 9) });
    expect(appendPage([a, b], [b, c]).map((n) => n.id)).toEqual(["a", "b", "c"]);
    expect(appendPage([], [a]).map((n) => n.id)).toEqual(["a"]);
  });
});

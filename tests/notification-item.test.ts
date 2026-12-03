import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { appendPage, popoverPlacement } from "@/components/shell/notification-bell";
import { NotificationItem, dayGroup, filterNotifications, groupByDay, itemText, relativeTime } from "@/components/shell/notification-item";
import { notificationMeta, type NotificationDto } from "@/shared";

const now = new Date(2026, 11, 3, 14, 0); // 3 Dec 2026, 14:00 local
const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).toISOString();
const dto = (over: Partial<NotificationDto> = {}): NotificationDto => {
  const n = { id: "n1", kind: "TASK_ASSIGNED", count: 1, brandId: "b1", taskId: "t1", taskTitle: "Write the spring post", actor: { id: "u1", name: "Ana", gone: false, client: false }, alert: null, workflow: null, readAt: null, createdAt: at(3, 13), ...over };
  return { ...n, ...notificationMeta(n) };
};
const html = (n: NotificationDto) => renderToStaticMarkup(createElement(NotificationItem, { n, now, action: n.action, onOpen: () => undefined }));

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

  it("groups Today, Yesterday and Earlier by the local calendar day", () => {
    expect(dayGroup(new Date(2026, 11, 3, 0, 0).toISOString(), now)).toBe("Today");
    expect(dayGroup(new Date(2026, 11, 2, 23, 59).toISOString(), now)).toBe("Yesterday");
    expect(dayGroup(new Date(2026, 11, 2, 0, 0).toISOString(), now)).toBe("Yesterday");
    expect(dayGroup(new Date(2026, 11, 1, 23, 59).toISOString(), now)).toBe("Earlier");
    expect(groupByDay(list, now).map((g) => [g.day, g.items.map((n) => n.id)])).toEqual([["Today", ["a"]], ["Yesterday", ["b"]], ["Earlier", ["c"]]]);
    expect(groupByDay([], now)).toEqual([]);
    // Newest first inside a day, read or not.
    const today = [dto({ id: "old", createdAt: at(3, 8) }), dto({ id: "new", readAt: at(3, 13), createdAt: at(3, 13) })];
    expect(groupByDay(today, now)[0].items.map((n) => n.id)).toEqual(["new", "old"]);
  });

  it("says how long ago in short words", () => {
    expect(relativeTime(new Date(now.getTime() - 20_000).toISOString(), now)).toBe("Just now");
    expect(relativeTime(new Date(now.getTime() - 5 * 60_000).toISOString(), now)).toBe("5m ago");
    expect(relativeTime(new Date(now.getTime() - 3 * 3600_000).toISOString(), now)).toBe("3h ago");
    expect(relativeTime(new Date(now.getTime() - 2 * 86400_000).toISOString(), now)).toBe("2d ago");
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

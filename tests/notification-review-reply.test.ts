import { describe, expect, it } from "vitest";
import { notificationTarget } from "@/components/shell/notification-bell";
import { itemText, notificationText, pileOf } from "@/components/shell/notification-item";
import { notificationMeta, type NotificationDto } from "@/shared";

/** A notice as the list endpoint sends it: its category and action from the shared mapping. */
const dto = (n: Omit<NotificationDto, "category" | "action">): NotificationDto => ({ ...n, ...notificationMeta(n) });
const base = { id: "n1", kind: "REVIEW_REPLY", count: 1, brandId: "b1", taskId: null, taskTitle: null, actor: null, alert: null, workflow: null, readAt: null, createdAt: "2026-12-22T10:00:00.000Z" };

describe("review reply notices in the bell", () => {
  it("say what they are about, counts only", () => {
    expect(notificationText(dto({ ...base, reviewReply: { event: "drafts", count: 3 } }))).toBe("3 review replies waiting for approval");
    expect(notificationText(dto({ ...base, reviewReply: { event: "drafts", count: 1 } }))).toBe("1 review reply waiting for approval");
    expect(notificationText(dto({ ...base, reviewReply: { event: "problems", count: 1 } }))).toBe("1 review reply has a problem");
    expect(notificationText(dto({ ...base, reviewReply: { event: "problems", count: 2 } }))).toBe("2 review replies have problems");
    expect(notificationText(dto({ ...base, reviewReply: { event: "ai_failed", count: 2 } }))).toBe("2 review replies couldn't be drafted");
    expect(itemText(dto({ ...base, reviewReply: { event: "drafts", count: 3 } }))).toEqual({ title: "3 review replies waiting for approval", description: null, context: null });
  });

  it("never read as a task, also from an older server that sends no event, or as a group", () => {
    expect(notificationText(dto(base))).toBe("Review replies need attention");
    expect(notificationText(dto({ ...base, reviewReply: null }))).toBe("Review replies need attention");
    expect(notificationText(dto({ ...base, count: 2, reviewReply: { event: "drafts", count: 5 } }))).toBe("2 review reply updates");
    expect(pileOf({ kind: "REVIEW_REPLY" })).toBe("Reviews");
  });

  it("open /reviews, only with the reviews flag", () => {
    const n = dto({ ...base, reviewReply: { event: "problems", count: 1 } });
    expect(n.action).toEqual({ label: "Open reviews", href: "/reviews" });
    expect(notificationTarget(n)).toBeNull();
    expect(notificationTarget(n, { reviews: false, data: true })).toBeNull();
    expect(notificationTarget(n, { reviews: true })).toBe("/reviews");
  });
});

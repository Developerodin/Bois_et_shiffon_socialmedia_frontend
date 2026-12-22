import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BellBadge, noticesIn, notificationTarget } from "@/components/shell/notification-bell";
import { badgeLabel } from "@/lib/badge-label";
import { notificationText, workflowNoticeText } from "@/components/shell/notification-item";
import { notificationMeta, type NotificationDto } from "@/shared";

/** A notice as the list endpoint sends it: its category and action from the shared mapping. */
const dto = (n: Omit<NotificationDto, "category" | "action">): NotificationDto => ({ ...n, ...notificationMeta(n) });
import { taskHref } from "@/lib/workspace-view";

describe("notification bell", () => {
  it("badge reads 99+ at the cap and hides at 0", () => {
    expect(badgeLabel(0)).toBeNull();
    expect(badgeLabel(1)).toBe("1");
    expect(badgeLabel(99)).toBe("99");
    expect(badgeLabel(100)).toBe("99+");
    expect(renderToStaticMarkup(createElement(BellBadge, { count: 0 }))).toBe("");
    expect(renderToStaticMarkup(createElement(BellBadge, { count: 100 }))).toContain("99+");
  });

  it("says what happened as plain words", () => {
    const n = { id: "n1", count: 1, brandId: "b1", taskId: "t1", taskTitle: "<b>Fix</b>", actor: { id: "u1", name: "Ana", gone: false, client: false }, alert: null, workflow: null, readAt: null, createdAt: "2026-11-23T10:00:00.000Z" };
    expect(notificationText(dto({ ...n, kind: "TASK_ASSIGNED" }))).toBe("Ana assigned you a task");
    expect(notificationText(dto({ ...n, kind: "REVIEW_REQUESTED" }))).toBe("Ana asked you to review a task");
    expect(notificationText(dto({ ...n, kind: "TASK_OVERDUE" }))).toBe("A task of yours is overdue");
    expect(notificationText(dto({ ...n, kind: "TASK_RECHECK", actor: null }))).toBe("Time to recheck a task");
    expect(notificationText(dto({ ...n, kind: "TASK_APPROVED" }))).toBe("Ana approved your task");
    expect(notificationText(dto({ ...n, kind: "TASK_CHANGES_REQUESTED" }))).toBe("Ana asked for changes to your task");
    expect(notificationText(dto({ ...n, kind: "TASK_OVERDUE", count: 3 }))).toBe("3 of your tasks are overdue");
    expect(notificationText(dto({ ...n, kind: "REVIEW_REQUESTED", count: 2 }))).toBe("2 tasks waiting for your review");
  });

  it("an auto-publish problem says why, as text, and opens the post", () => {
    const n = { id: "n9", kind: "PUBLISH_PROBLEM", count: 1, brandId: "b1", taskId: null, taskTitle: null, actor: null, alert: null, workflow: null, readAt: null, createdAt: "2026-12-04T10:00:00.000Z", publishProblem: { itemId: "p1", title: "Oak table", message: "This channel needs an image" } };
    const d = dto(n);
    expect(notificationText(d)).toBe("Auto-publish couldn't schedule this post: This channel needs an image.");
    expect(d).toMatchObject({ category: "error", action: { label: "Open post", href: "/calendar?post=p1" } });
    expect(notificationText(dto({ ...n, publishProblem: null }))).toBe("Auto-publish couldn't schedule an approved post.");
    expect(notificationText(dto({ ...n, count: 2 }))).toBe("2 approved posts couldn't be scheduled automatically");
  });

  it("a disconnected-channel notice names the network and the posts", () => {
    const n = { id: "n3", kind: "CHANNEL_DISCONNECTED", count: 1, brandId: "b1", taskId: null, taskTitle: null, actor: null, alert: null, workflow: null, readAt: null, createdAt: "2026-12-04T10:00:00.000Z" };
    expect(notificationText(dto({ ...n, disconnected: { provider: "INSTAGRAM", count: 3 } }))).toBe("3 planned posts on Instagram can't go out: Instagram isn't connected");
    expect(notificationText(dto({ ...n, disconnected: { provider: "META", count: 1 } }))).toBe("1 planned post on Facebook can't go out: Facebook isn't connected");
    expect(notificationText(dto(n))).toBe("Planned posts can't go out: a channel isn't connected");
    expect(notificationText(dto({ ...n, count: 2 }))).toBe("2 channels need connecting for planned posts");
    expect(dto(n).action).toEqual({ label: "Open channels", href: "/social" });
  });

  it("a low Google review: new or changed, stars only; opens its review on /reviews, only with the reviews flag", () => {
    const n = { id: "n4", kind: "REVIEW_ALERT", count: 1, brandId: "b1", taskId: null, taskTitle: null, actor: null, alert: null, workflow: null, readAt: null, createdAt: "2026-12-22T10:00:00.000Z", review: { reviewId: "AbC/1", rating: 1, changed: false } };
    expect(notificationText(dto(n))).toBe("New 1-star Google review");
    expect(notificationText(dto({ ...n, review: { reviewId: "r", rating: 2, changed: true } }))).toBe("A Google review is now 2 stars");
    expect(notificationText(dto({ ...n, review: { reviewId: "r", rating: 1, changed: true } }))).toBe("A Google review is now 1 star");
    expect(notificationText(dto({ ...n, review: null }))).toBe("A low-rated Google review");
    expect(notificationText(dto({ ...n, count: 3 }))).toBe("3 low-rated Google reviews");
    expect(dto(n)).toMatchObject({ category: "action", action: { label: "Open review", href: "/reviews?review=AbC%2F1" } });
    expect(notificationTarget(dto(n))).toBeNull();
    expect(notificationTarget(dto(n), { reviews: true })).toBe("/reviews?review=AbC%2F1");
    expect(notificationTarget(dto({ ...n, count: 2 }), { reviews: true })).toBe("/reviews");
  });

  const alert = { id: "n2", kind: "AD_ALERT", count: 1, brandId: "b2", taskId: null, taskTitle: null, actor: null, workflow: null, readAt: null, createdAt: "2026-11-23T10:00:00.000Z" };

  it("an ads alert reads as its server text, as text: markup stays literal", () => {
    const text = '<img src=x onerror=alert(1)> Campaign "Spring" spent 46.10 EUR';
    const n = { ...alert, alert: { kind: "NO_PURCHASES" as const, text } };
    expect(notificationText(dto(n))).toBe(text);
    expect(notificationText(dto({ ...n, alert: null }))).toBe("Ads alert");
    expect(notificationText(dto({ ...n, count: 3 }))).toBe("3 ads alerts");
    // React escapes it like any text child.
    expect(renderToStaticMarkup(createElement("span", null, notificationText(dto(n))))).toContain("&lt;img");
  });

  it("a search traffic alert opens its page's history, or the Search tab, only with the data flag", () => {
    const seo = { ...alert, kind: "SEO_ALERT", alert: { kind: "CLICKS_DOWN" as const, text: "2 pages losing search traffic, e.g. /a", seoUrl: "https://shop.test/a b" } };
    expect(notificationText(dto(seo))).toBe("2 pages losing search traffic, e.g. /a");
    expect(notificationText(dto({ ...seo, count: 3 }))).toBe("3 search traffic alerts");
    expect(notificationTarget(dto(seo))).toBeNull();
    expect(notificationTarget(dto(seo), { data: true })).toBe("/performance/url?u=https%3A%2F%2Fshop.test%2Fa%20b");
    expect(notificationTarget(dto({ ...seo, count: 2 }), { data: true })).toBe("/performance?tab=search");
    expect(notificationTarget(dto({ ...seo, alert: { kind: "SITE_DOWN", text: "x" } }), { data: true })).toBe("/performance?tab=search");
  });

  it("an ads alert opens the Performance report's Meta Ads tab, one or a group, with no task; a task notice its task or list", () => {
    expect(notificationTarget(dto({ ...alert, alert: { kind: "SPEND_UP", text: "x" } }))).toBe("/ads?tab=ads");
    expect(notificationTarget(dto({ ...alert, count: 2, alert: null }))).toBe("/ads?tab=ads");
    const task = { ...alert, kind: "TASK_ASSIGNED", taskId: "t 1", alert: null };
    expect(notificationTarget(dto(task))).toBe("/tasks?task=t%201");
    expect(notificationTarget(dto({ ...task, count: 2 }))).toBe("/tasks?view=mine");
    expect(notificationTarget(dto({ ...task, taskId: null }))).toBeNull();
  });
});

describe("taskHref", () => {
  it("opens in this page's peek where there is one, else on /tasks", () => {
    expect(taskHref("/", "?panel=content&post=p1", "t1")).toBe("/?panel=content&task=t1");
    expect(taskHref("/tasks", "?area=seo", "t1")).toBe("/tasks?area=seo&task=t1");
    expect(taskHref("/projects/p1", "", "t1")).toBe("/projects/p1?task=t1");
    expect(taskHref("/library", "?x=1", "t1")).toBe("/tasks?task=t1");
  });

  it("a workflow notice: its title, explanation and action from the server's event and numbers, opening its workflow on the calendar", () => {
    const input = { productMode: "manual" as const, productIds: ["p1", "p2"], targets: [{ channel: "INSTAGRAM_POST", connectionId: null }] };
    const base = { id: "n3", count: 1, brandId: "b2", taskId: null, taskTitle: null, actor: null, readAt: null, createdAt: "2026-11-23T10:00:00.000Z" };
    const wf = (event: string, over: object = {}) => ({ ...base, kind: "WORKFLOW", alert: null, workflow: { id: "w 1", event: event as "plan", count: 3, input, ...over } });
    expect(workflowNoticeText(dto({ ...wf("started", { count: 0 }), actor: { id: "u1", name: "Asha" } } as never))).toEqual({ title: "Workflow started", detail: "Asha started creating posts with agents. You'll hear when there's something to review." });
    expect(workflowNoticeText(dto(wf("ideas")))).toEqual({ title: "Ideas ready for review", detail: "3 new content ideas are ready for review." });
    expect(workflowNoticeText(dto(wf("plan")))!.detail).toBe("3 posts have been planned across your selected channels.");
    expect(workflowNoticeText(dto(wf("briefs", { count: 1 })))).toEqual({ title: "Briefs ready for review", detail: "1 brief is ready for review." });
    expect(workflowNoticeText(dto(wf("drafts")))).toEqual({ title: "Drafts ready for approval", detail: "3 drafts are ready for approval." });
    expect(workflowNoticeText(dto(wf("blocked", { count: 2, ready: 1 })))).toEqual({ title: "Drafts need attention", detail: "2 drafts need attention before approval. 1 other is ready." });
    expect(workflowNoticeText(dto(wf("failed", { count: 0, stage: "creator" })))).toEqual({ title: "Workflow step failed", detail: "The Creator couldn't finish." });
    expect(notificationText(dto(wf("plan", { count: 5 })))).toBe("Plan ready for review");
    expect(notificationTarget(dto(wf("plan")))).toBe("/calendar?workflow=w%201");
    expect(workflowNoticeText(dto({ ...base, kind: "TASK_ASSIGNED", alert: null, workflow: null }))).toBeNull();
  });
});

describe("deploy skew", () => {
  it("a notice from a server that sends no action still opens its place", () => {
    const old = { id: "n9", kind: "TASK_ASSIGNED", count: 1, brandId: "b", taskId: "t 1", taskTitle: null, actor: null, alert: null, workflow: null, readAt: null, createdAt: "2026-11-23T10:00:00.000Z" } as unknown as NotificationDto;
    expect(notificationTarget(old)).toBe("/tasks?task=t%201");
  });
});

describe("the bell's header counts lines the way the badge does", () => {
  it("a workflow's row counts once, whatever it holds; other groups count their notices", () => {
    expect(noticesIn({ kind: "WORKFLOW", count: 2 })).toBe(1);
    expect(noticesIn({ kind: "TASK_ASSIGNED", count: 3 })).toBe(3);
    expect(noticesIn({ kind: "TASK_ASSIGNED", count: 1 })).toBe(1);
  });
});

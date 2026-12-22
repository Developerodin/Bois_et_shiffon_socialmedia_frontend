// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NotificationPile, pileOf } from "@/components/shell/notification-item";
import { notificationMeta, type NotificationDto } from "@/shared";

afterEach(cleanup);

const notice = (id: string, text: string, readAt: string | null = null): NotificationDto => {
  const n = { id, kind: "AD_ALERT", count: 1, brandId: "b1", taskId: null, taskTitle: null, actor: null, alert: { text }, workflow: null, readAt, createdAt: "2026-12-17T10:00:00.000Z" } as unknown as NotificationDto;
  return { ...n, ...notificationMeta(n) };
};
const show = (items: NotificationDto[], unread: number) => {
  const onOpen = vi.fn();
  render(<NotificationPile name="Ads alerts" items={items} unread={unread} now={new Date("2026-12-17T12:00:00Z")} zones={{ brand: "UTC", viewer: "UTC" }} actionFor={(n) => n.action} onOpen={onOpen} />);
  return onOpen;
};
const row = (text: string) => screen.getByText(text).closest("button")!;

it("pressing a pile fans it out and opens nothing; its notices then open one by one", () => {
  const items = [notice("1", "First", "2026-12-17T11:00:00Z"), notice("2", "Second"), notice("3", "Third")];
  const onOpen = show(items, 2);
  expect(row("First").getAttribute("aria-expanded")).toBe("false");
  expect(within(row("First")).getByText("Show 2 more")).toBeTruthy();
  expect(row("First").textContent).toContain("2 unread");
  expect(row("Second").closest("[inert]")).toBeTruthy();
  fireEvent.click(row("First"));
  expect(onOpen).not.toHaveBeenCalled();
  expect(row("First").getAttribute("aria-expanded")).toBeNull();
  expect(row("Second").closest("[inert]")).toBeNull();
  fireEvent.click(row("First"), { detail: 2 }); // a double click's second one
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.click(row("Second"));
  expect(onOpen).toHaveBeenCalledWith(items[1]);
  fireEvent.click(screen.getByRole("button", { name: "Show less" }));
  expect(row("Second").closest("[inert]")).toBeTruthy();
  expect(document.activeElement).toBe(row("First"));
});

it("one notice is no pile", () => {
  const onOpen = show([notice("1", "Only")], 1);
  expect(screen.queryByText("Show less")).toBeNull();
  fireEvent.click(row("Only"));
  expect(onOpen).toHaveBeenCalled();
});

it("piles by what a notice is about", () => {
  expect(["TASK_OVERDUE", "REVIEW_REQUESTED", "AD_ALERT", "PUBLISH_PROBLEM", "POST_DATE", "REVIEW_ALERT", "SOMETHING_NEW"].map((kind) => pileOf({ kind } as never))).toEqual(["Tasks", "Tasks", "Ads alerts", "Posts", "Posts", "Reviews", "Tasks"]);
});

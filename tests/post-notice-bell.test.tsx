// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/calendar", useSearchParams: () => new URLSearchParams() }));

import { NotificationBell, notificationTarget } from "@/components/shell/notification-bell";
import { itemText, pileOf } from "@/components/shell/notification-item";
import { subscribeShared } from "@/components/workspace/use-job";
import { notificationMeta, type NotificationDto } from "@/shared";

const notice = (over: object = {}, postNotice: object | null = {}): NotificationDto => {
  const n = {
    id: "n1", kind: "POST_NOTICE", count: 1, brandId: "b", taskId: null, taskTitle: null, actor: { id: "u1", name: "Vera Viewer", gone: false, client: false }, alert: null, workflow: null, readAt: null, createdAt: new Date().toISOString(),
    postNotice: postNotice && { event: "message", itemId: "p1", title: "Terracotta tablecloth", text: "The price is wrong", ...postNotice }, ...over,
  } as NotificationDto;
  return { ...n, ...notificationMeta(n) };
};
const title = (n: NotificationDto) => itemText(n).title;

describe("a message on a post, in the bell", () => {
  it("says who wrote, who answered, and which client a colleague wrote to", () => {
    expect(itemText(notice())).toEqual({ title: 'Vera Viewer wrote about "Terracotta tablecloth"', description: "The price is wrong", context: null });
    expect(title(notice({}, { event: "answer" }))).toBe('Vera Viewer answered on "Terracotta tablecloth"');
    expect(title(notice({}, { event: "toClient", clientName: "Clara Client" }))).toBe('Vera Viewer wrote to Clara Client about "Terracotta tablecloth"');
    expect(title(notice({}, { event: "toClient", clientName: "A client" }))).toBe('Vera Viewer wrote to a client about "Terracotta tablecloth"');
  });
  it("a client without a name is a client, a colleague without one a team member", () => {
    const by = (client: boolean) => ({ actor: { id: "u1", name: "A team member", gone: false, client } });
    expect(title(notice(by(true)))).toBe('A client wrote about "Terracotta tablecloth"');
    expect(title(notice(by(true), { event: "answer" }))).toBe('A client answered on "Terracotta tablecloth"');
    expect(title(notice(by(false)))).toBe('A team member wrote about "Terracotta tablecloth"');
  });
  it("an event it doesn't know, and a notice without its data, still read as a sentence", () => {
    expect(title(notice({}, { event: "later" }))).toBe('Something new on "Terracotta tablecloth"');
    expect(title(notice({ actor: null }, null))).toBe("Someone wrote about a post");
  });
  it("piles under Posts and opens the post", () => {
    expect(pileOf(notice())).toBe("Posts");
    expect(notificationTarget(notice(), { tasks: false })).toBe("/calendar?post=p1");
  });
  it("a task's notice opens nothing where the Tasks page is off", () => {
    const task = notice({ kind: "TASK_ASSIGNED", taskId: "t1", taskTitle: "Write" }, null);
    expect(notificationTarget(task, { tasks: false })).toBeNull();
    expect(notificationTarget(task)).toBe("/tasks?task=t1");
  });
});

describe("pressing it", () => {
  let asked: string[];
  beforeEach(() => {
    asked = [];
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify(url.includes("/messages") ? { messages: [] } : { count: 1, notifications: [notice()], nextCursor: null }));
    }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

  it("reads the messages of that post again where they are on screen", async () => {
    const url = "/api/v1/workspaces/w/brands/b/content/p1/messages";
    const off = subscribeShared(url, () => undefined);
    render(<NotificationBell workspaceId="w" brandId="b" tasksOn={false} />);
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    await tick();
    expect(asked).not.toContain(url);
    fireEvent.click(screen.getByRole("button", { name: /wrote about/ }));
    await tick();
    expect(asked.filter((u) => u === url)).toHaveLength(1);
    expect(window.location.search).toBe("?post=p1");
    off();
  });
});

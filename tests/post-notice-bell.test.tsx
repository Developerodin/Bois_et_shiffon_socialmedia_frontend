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

describe("a post's steps, in the bell", () => {
  const step = (event: string, over: object = {}, n: object = {}) => notice({ actor: null, ...n }, { event, text: "", ...over });
  it("waiting, failed its check and ready: one post, or how many, with the project under it", () => {
    const project = "Oak and Linen";
    const lines = (event: string) => [itemText(step(event, { project })), itemText(step(event, { project }, { count: 12 }))].map((t) => [t.title, t.description, t.context]);
    expect(lines("waiting")).toEqual([['"Terracotta tablecloth" waits for your approval', project, null], ["12 posts wait for your approval", project, null]]);
    expect(lines("check")).toEqual([['"Terracotta tablecloth" failed its quality check and needs your decision', project, null], ["12 drafts failed their quality check and need your decision", project, null]]);
    expect(lines("ready")).toEqual([['"Terracotta tablecloth" is approved and ready to schedule', project, null], ["12 posts are ready to schedule", project, null]]);
  });
  it("a decision: who, the note, what happens next; a client is named so", () => {
    const by = (name: string, client = false) => ({ actor: { id: "u1", name, gone: false, client } });
    expect(itemText(step("approved", { state: "ready" }, by("Dana")))).toEqual({ title: 'Dana approved "Terracotta tablecloth"', description: "It's ready to schedule.", context: null });
    expect(itemText(step("approved", { state: "scheduled" }, by("Dana"))).description).toBe("It's scheduled.");
    expect(itemText(step("approved", {}, by("Dana"))).description).toBeNull();
    expect(itemText(step("changes", { text: "It seats eight" }, by("Sam", true)))).toEqual({ title: 'Sam (client) asked for changes on "Terracotta tablecloth"', description: "It seats eight", context: null });
    expect(title(step("changes", { wasScheduled: true }, by("Sam", true)))).toBe('Sam (client) took "Terracotta tablecloth" off the schedule and asked for changes');
    expect(title(step("rejected", {}, by("A team member", true)))).toBe('A client rejected "Terracotta tablecloth"');
    expect(itemText(step("changes", { text: "Louder", state: "edit" }, by("Dana")))).toMatchObject({ description: "Louder", context: "Edit it to send it for approval again." });
    expect(itemText(step("changes", { text: "Louder", state: "teamEdits" }, by("Dana")))).toMatchObject({ description: "Louder", context: "The team has to edit it, then it needs approval again." });
  });
  it("one opens its post, several the calendar's list of them", () => {
    expect(notificationTarget(step("waiting"))).toBe("/calendar?post=p1");
    expect(["waiting", "check", "ready"].map((e) => notificationTarget(step(e, {}, { count: 2 })))).toEqual([
      "/calendar?cf_status=awaiting&view=list", "/calendar?cf_status=toWrite&cf_need=blocked&view=list", "/calendar?cf_status=approved&view=list",
    ]);
  });
});

describe("pressing it", () => {
  let asked: string[];
  let sent: unknown[];
  let shown: NotificationDto;
  beforeEach(() => {
    asked = [];
    sent = [];
    shown = notice();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      asked.push(url);
      if (url.includes("/notifications/read")) sent.push(JSON.parse(String(init!.body)));
      return new Response(JSON.stringify(url.includes("/messages") ? { messages: [] } : { count: 1, notifications: [shown], nextCursor: null }));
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

  it("a group is read by its event, so a colleague's message stays unread", async () => {
    shown = notice({ count: 12 }, { event: "waiting" });
    render(<NotificationBell workspaceId="w" brandId="b" tasksOn={false} />);
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    await tick();
    fireEvent.click(screen.getByRole("button", { name: /12 posts wait/ }));
    await tick();
    expect(sent).toEqual([{ group: { kind: "POST_NOTICE", brandId: "b", upTo: shown.createdAt, event: "waiting" } }]);
  });
});

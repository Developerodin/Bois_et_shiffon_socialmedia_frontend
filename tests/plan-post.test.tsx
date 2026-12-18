// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  pages: {} as Record<string, unknown>,
  hide: vi.fn(), refresh: vi.fn(async () => {}), reload: vi.fn(async () => {}),
  answer: vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>(),
}));
vi.mock("@/components/workspace/use-ideas-pages", () => ({ useIdeasPages: () => m.pages }));
vi.mock("@/components/settings/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/settings/api")>()), request: (url: string, init?: RequestInit) => m.answer(url, init) }));

import { ReadyToPlan } from "@/components/agents/drawer/ready-to-plan";
import { ApiError } from "@/components/settings/api";
import { FeaturesProvider } from "@/components/shell/features";
import { clearToasts, currentToasts, runToastAction } from "@/components/ui/toast";

const DAY = 86_400_000;
const next = new Date(Math.floor(Date.now() / DAY) * DAY + 2 * DAY + 9 * 3_600_000).toISOString();
const START = {
  idea: { id: "i1", title: "Oak care", angle: "3 steps" }, timeZone: "Europe/Paris", posts: [] as unknown[],
  channels: [
    { channel: "INSTAGRAM_POST", suggested: true, accounts: [{ connectionId: "ig", name: "@oak" }], next },
    { channel: "INSTAGRAM_REEL", suggested: true, accounts: [{ connectionId: "ig", name: "@oak" }], next },
    { channel: "FACEBOOK_POST", suggested: false, accounts: [{ connectionId: "f1", name: "Page one" }, { connectionId: "f2", name: "Page two" }], next },
    { channel: "PINTEREST_PIN", suggested: true, accounts: [], next },
  ],
};
const idea = (id: string, extra: object = {}) => ({ id, title: `Idea ${id}`, channels: ["INSTAGRAM_POST"], status: "SHORTLISTED", ...extra });
const list = (over: object = {}) => ({ items: [idea("i1"), idea("i2", { inWorkflow: true })], facets: { shortlisted: 2, shortlistedFree: 1 }, hiddenCount: 0, failed: false, hasMore: false, more: "idle", hide: m.hide, refresh: m.refresh, reload: m.reload, ...over });
const open = vi.fn();
const show = (perms = ["content.create"], features = ["scout-ideas"]) => render(<FeaturesProvider features={features}><ReadyToPlan base="/b" perms={perms} onOpenPost={open} /></FeaturesProvider>);
const posted = () => m.answer.mock.calls.filter(([, i]) => i?.method === "POST").map(([, i]) => JSON.parse(String(i!.body)));
let post: () => Promise<unknown>;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  clearToasts();
  for (const f of [m.hide, m.refresh, m.reload, m.answer, open]) f.mockClear();
  m.pages = list();
  post = async () => ({ posts: [{ id: "p1", title: "Oak care", channel: "INSTAGRAM_POST", status: "PLANNED", scheduledFor: next }] });
  m.answer.mockImplementation(async (url, init) => (init?.method === "POST" ? post() : url.endsWith("/plan") ? START : { items: [] }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const openWindow = async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Plan post: Idea i1" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("Where and when");
  return within(dialog);
};

describe("Ready to plan", () => {
  it("counts the ideas no workflow holds, and gives a held one no button", () => {
    show();
    expect(screen.getByRole("heading", { name: "Ready to plan (1)" })).toBeTruthy();
    expect(screen.getByText("Waiting in a workflow")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Plan post/ })).toHaveLength(1);
  });
  it("says loading, empty and failed, never a 0 it didn't read", () => {
    m.pages = list({ items: null, facets: null });
    const { unmount } = show();
    expect(screen.getByRole("heading", { name: "Ready to plan" })).toBeTruthy();
    unmount();
    m.pages = list({ items: null, facets: null, failed: true });
    const failed = show();
    expect(screen.getByRole("heading", { name: "Ready to plan" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(m.reload).toHaveBeenCalled();
    failed.unmount();
    m.pages = list({ items: [], facets: { shortlisted: 0, shortlistedFree: 0 } });
    show();
    expect(screen.getByText(/Nothing is shortlisted/)).toBeTruthy();
  });
  it("has no button for someone who can't create, and nothing with the flag off", () => {
    show([]);
    expect(screen.queryByRole("button", { name: /Plan post/ })).toBeNull();
    cleanup();
    const { container } = show(["content.create"], []);
    expect(container.innerHTML).toBe("");
  });
});

describe("the Plan post window", () => {
  it("ticks Scout's connected channels, never the reel, and says who makes the video", async () => {
    const w = await openWindow();
    const ticked = w.getAllByRole("checkbox").filter((c) => (c as HTMLInputElement).checked);
    expect(ticked).toHaveLength(1);
    expect(w.getByText(/The agents don.t make reels: you add the video yourself/)).toBeTruthy();
    fireEvent.click(ticked[0]!);
    expect(w.getByText("Choose at least one channel.")).toBeTruthy();
    expect((w.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("LinkedIn: by hand without a Page (an older server says nothing), Reconnect when its Page stopped working", async () => {
    const said = async (byHand?: boolean) => {
      const channels = [...START.channels, { channel: "LINKEDIN_POST", suggested: true, accounts: [], next, byHand }];
      m.answer.mockImplementation(async (url) => (url.endsWith("/plan") ? { ...START, channels } : { items: [] }));
      const w = await openWindow();
      const box = w.getByRole("checkbox", { name: /LinkedIn/ }) as HTMLInputElement;
      if (!box.checked) fireEvent.click(box);
      const text = box.closest("li")!.textContent!;
      cleanup();
      return text;
    };
    expect(await said()).toContain("You post it by hand");
    expect(await said(true)).toContain("You post it by hand");
    const broken = await said(false);
    expect(broken).toContain("Needs reconnecting");
    expect(broken).toContain("Reconnect the account before it can go out.");
    expect(broken).not.toContain("by hand");
  });

  it("several LinkedIn Pages: no Next until the person picks one, and that one is sent", async () => {
    const accounts = [{ connectionId: "l1", name: "Oak" }, { connectionId: "l2", name: "Oak Outlet" }];
    m.answer.mockImplementation(async (url, init) => (init?.method === "POST" ? post() : url.endsWith("/plan") ? { ...START, channels: [{ channel: "LINKEDIN_POST", suggested: true, byHand: false, accounts, next }] } : { items: [] }));
    const w = await openWindow();
    const go = () => w.getByRole("button", { name: "Next" }) as HTMLButtonElement;
    expect(go().disabled).toBe(true);
    expect(w.getByText("Choose the LinkedIn Page to post from.")).toBeTruthy();
    const select = w.getByRole("combobox", { name: "Account for LinkedIn" }) as HTMLSelectElement;
    expect(select.selectedOptions[0]!.textContent).toBe("Choose a Page");
    fireEvent.change(select, { target: { value: "l2" } });
    fireEvent.click(go());
    expect(w.getByText(/LinkedIn · Oak Outlet/)).toBeTruthy();
    fireEvent.click(w.getByRole("button", { name: "Add to calendar" }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0].posts).toMatchObject([{ channel: "LINKEDIN_POST", connectionId: "l2" }]);
  });

  it("looks first, then sends one request however often it is pressed, and links to the post", async () => {
    const w = await openWindow();
    fireEvent.click(w.getByRole("checkbox", { name: /Reel/ }));
    fireEvent.click(w.getByRole("button", { name: "Next" }));
    expect(document.activeElement?.textContent).toBe("These 2 posts go on the calendar");
    expect(w.getAllByText("The Brief writer and the Creator write it next.")).toHaveLength(1);
    expect(w.getByText("You add the video yourself.")).toBeTruthy();
    expect(posted()).toHaveLength(0);
    const add = w.getByRole("button", { name: "Add to calendar" });
    fireEvent.click(add);
    fireEvent.click(add);
    await waitFor(() => expect(m.hide).toHaveBeenCalledWith(["i1"]));
    expect(posted()).toHaveLength(1);
    expect(posted()[0].posts.map((p: { channel: string; scheduledFor: string }) => [p.channel, p.scheduledFor])).toEqual([["INSTAGRAM_POST", next], ["INSTAGRAM_REEL", next]]);
    expect(screen.queryByRole("dialog")).toBeNull();
    runToastAction(currentToasts()[0]!.id);
    expect(open).toHaveBeenCalledWith("p1");
  });

  it("keeps the request id for a retry after a lost answer", async () => {
    const w = await openWindow();
    const ok = post;
    post = async () => { throw new Error("offline"); };
    fireEvent.click(w.getByRole("button", { name: "Next" }));
    fireEvent.click(w.getByRole("button", { name: "Add to calendar" }));
    await w.findByRole("alert");
    post = ok;
    fireEvent.click(w.getByRole("button", { name: "Add to calendar" }));
    await waitFor(() => expect(m.hide).toHaveBeenCalled());
    expect(posted()).toHaveLength(2);
    expect(posted()[0].requestId).toBe(posted()[1].requestId);
    expect(currentToasts()[0]!.title).toBe("Added to the calendar");
  });

  it("shows the posts of an idea someone planned meanwhile", async () => {
    const w = await openWindow();
    post = async () => { throw new ApiError(409, "x", "already_planned", { posts: [{ id: "p9", title: "Oak care", channel: "FACEBOOK_POST", status: "PLANNED", scheduledFor: next }] }); };
    fireEvent.click(w.getByRole("button", { name: "Next" }));
    fireEvent.click(w.getByRole("button", { name: "Add to calendar" }));
    fireEvent.click(await w.findByRole("button", { name: /^Open post: Oak care/ }));
    expect(open).toHaveBeenCalledWith("p9");
    expect(m.refresh).toHaveBeenCalled();
  });

  it("goes back to the choices for a refusal they caused, and shows the server's words for one without a code", async () => {
    const w = await openWindow();
    post = async () => { throw new ApiError(422, "x", "past_date"); };
    fireEvent.click(w.getByRole("button", { name: "Next" }));
    fireEvent.click(w.getByRole("button", { name: "Add to calendar" }));
    expect((await w.findByRole("alert")).textContent).toMatch(/has passed/);
    expect(w.getByText("Where and when")).toBeTruthy();
    post = async () => { throw new ApiError(429, "Too many requests: try again in a minute"); };
    fireEvent.click(w.getByRole("button", { name: "Next" }));
    fireEvent.click(w.getByRole("button", { name: "Add to calendar" }));
    expect((await w.findByRole("alert")).textContent).toBe("Too many requests: try again in a minute");
  });

  it("asks for the account only where there are several, and before closing with changed choices", async () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    const w = await openWindow();
    fireEvent.click(w.getByRole("button", { name: "Cancel" }));
    expect(ask).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    const again = await openWindow();
    fireEvent.click(again.getByRole("checkbox", { name: /Facebook/ }));
    fireEvent.change(again.getByRole("combobox", { name: /Account for Facebook/ }), { target: { value: "f2" } });
    expect(again.getAllByRole("combobox")).toHaveLength(1);
    await act(async () => fireEvent.click(again.getByRole("button", { name: "Cancel" })));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
    ask.mockRestore();
  });
});

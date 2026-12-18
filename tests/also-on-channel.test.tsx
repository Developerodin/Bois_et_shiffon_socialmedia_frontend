// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC" }) }));

import { AlsoOnChannel } from "@/components/workspace/post-editor/also-on-channel";
import type { ContentItem } from "@/components/workspace/content-panels";

/** The editor's Channels row: the post's others, and Add channel. */
let bodies: Record<string, unknown>[];
let alsoOn: object[];
let list: object[];
let reply: () => Response;
let n = 0;
let base = "";
const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
beforeEach(() => {
  base = `/b${++n}`; // useJob keeps each URL's last answer
  bodies = [];
  alsoOn = [];
  list = [];
  reply = () => json({ id: "copy", repeated: false }, 201);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (typeof init?.body === "string") {
      bodies.push(JSON.parse(init.body));
      return reply();
    }
    if (url.endsWith("pinterest-boards")) return json({ accounts: [] });
    if (url.endsWith("/summary")) return json({ channels: [] });
    return url.endsWith("/content") ? json({ items: list }) : json({ alsoOn });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const show = (channel: string, o: { waits?: boolean; brief?: object; body?: object; opportunityId?: string; status?: string } = {}) =>
  render(<AlsoOnChannel url={`${base}/content/p1`} item={{ id: "p1", status: o.status ?? "AWAITING_APPROVAL", channel, brief: o.brief ?? {}, opportunityId: o.opportunityId, latest: { version: 4, body: { caption: "Oak.", hashtags: ["#oak"], photoKeys: ["w/b/1.jpg"], ...o.body }, photoUrls: [] } } as unknown as ContentItem} waits={!!o.waits} />);
const menu = () => {
  fireEvent.keyDown(screen.getByRole("button", { name: "Add channel" }), { key: "Enter" });
  return screen.getAllByRole("menuitem").map((i) => i.textContent);
};
const choose = (name: string) => {
  menu();
  fireEvent.click(screen.getByRole("menuitem", { name }));
};

describe("AlsoOnChannel", () => {
  it.each([["INSTAGRAM_CAROUSEL", "Facebook", "facebook"], ["X_POST", "Threads", "threads"], ["PINTEREST_PIN", "Instagram", "instagram"]])("%s: adds %s with the text shown, then links to it", async (channel, name, tick) => {
    show(channel);
    choose(name);
    expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toContain("Oak.");
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Oak, here." } });
    fireEvent.click(screen.getByRole("button", { name: `Add ${name}` }));
    expect((await screen.findByRole("link", { name: "Open it" })).getAttribute("href")).toBe("/calendar?post=copy");
    expect(bodies).toEqual([{ action: "addChannel", version: 4, tick, text: "Oak, here.", photoKeys: ["w/b/1.jpg"] }]);
    expect(menu()).not.toContain(name);
  });
  it("offers the channels it isn't on yet, and lists the others with their day", async () => {
    alsoOn = [{ id: "t", channel: "THREADS_POST", status: "AWAITING_APPROVAL", scheduledFor: null }];
    list = [{ id: "p1", opportunityId: "i" }, { id: "i2", channel: "X_POST", status: "APPROVED", scheduledFor: "2026-12-20T09:00:00Z", opportunityId: "i" }];
    show("INSTAGRAM_POST", { opportunityId: "i" });
    await waitFor(() => expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/calendar?post=t", "/calendar?post=i2"]));
    expect(screen.getAllByRole("link")[0]!.textContent).toContain("No date");
    expect(screen.getAllByRole("link")[1]!.textContent).toContain("20 Dec");
    expect(menu()).toEqual(["Facebook", "LinkedIn", "X", "Pinterest"]);
  });
  it("Pinterest needs its title and a text that fits; the board can wait", async () => {
    show("FACEBOOK_POST", { body: { caption: "a".repeat(801), hashtags: [] } });
    choose("Pinterest");
    const button = () => screen.getByRole("button", { name: "Add Pinterest" }) as HTMLButtonElement;
    expect(await screen.findByText(/Choose the board when scheduling/)).toBeTruthy();
    expect(button().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Pin title"), { target: { value: "Oak" } });
    expect(button().disabled).toBe(true);
    expect(screen.getByRole("button", { name: /^Shorten/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Oak." } });
    expect(button().disabled).toBe(false);
  });
  it("there already: says that post wasn't changed; a refusal keeps the form open", async () => {
    reply = () => json({ title: "x", detail: "This post has a newer draft. Reload it." }, 409);
    show("INSTAGRAM_POST");
    choose("Threads");
    fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This post has a newer draft. Reload it.");
    reply = () => json({ id: "old", repeated: true });
    fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
    expect(await screen.findByText(/already had one on Threads\. That one wasn’t changed/)).toBeTruthy();
    // What was written stays, to copy from; nothing is left to add.
    expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toContain("Oak.");
    expect(screen.queryByRole("button", { name: "Add Threads" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("a draft the server won't copy: says so before anyone writes a text", () => {
    show("INSTAGRAM_POST", { status: "DRAFT_REVIEW" });
    expect((screen.getByRole("button", { name: "Add channel" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/isn’t ready to copy/)).toBeTruthy();
  });
  it("a post with claims to confirm is approved first", () => {
    show("INSTAGRAM_POST", { body: { needsConfirmation: ["Solid oak"] } });
    expect((screen.getByRole("button", { name: "Add channel" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Approve this post first: it has claims to confirm.")).toBeTruthy();
    cleanup();
    show("INSTAGRAM_POST", { status: "APPROVED", body: { needsConfirmation: ["Solid oak"] } });
    expect((screen.getByRole("button", { name: "Add channel" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("no clear answer: says it may have been saved", async () => {
    reply = () => json({ title: "x", detail: "Broken." }, 500);
    show("INSTAGRAM_POST");
    choose("Threads");
    fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/It may have been saved: press Add Threads again, or check the calendar\.$/);
  });
  it("every picture taken off: says none goes there", () => {
    show("INSTAGRAM_POST", { body: { photoKeys: [1, 2, 3, 4, 5].map((i) => `w/b/${i}.jpg`) } });
    choose("X");
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    expect(screen.getByText("No picture goes to X: the ones left were taken off there.")).toBeTruthy();
  });
  it("the list is read again after one was added", async () => {
    show("INSTAGRAM_POST");
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await act(async () => {});
    choose("Threads");
    alsoOn = [{ id: "copy", channel: "THREADS_POST", status: "AWAITING_APPROVAL", scheduledFor: null }];
    fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
    expect((await screen.findByRole("link", { name: /^Threads.*No date/ })).getAttribute("href")).toBe("/calendar?post=copy");
  });
  it("waits for unsaved changes", () => {
    show("INSTAGRAM_POST", { waits: true });
    expect((screen.getByRole("button", { name: "Add channel" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Save your changes first/)).toBeTruthy();
  });
  it("a reel is marked, and unmarked", async () => {
    show("INSTAGRAM_REEL");
    fireEvent.click(screen.getByRole("button", { name: "Add Facebook" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove Facebook" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "addChannel", off: false }, { action: "addChannel", off: true }]));
  });
  it("nothing on a video", () => expect(show("YOUTUBE_VIDEO").container.innerHTML).toBe(""));
});

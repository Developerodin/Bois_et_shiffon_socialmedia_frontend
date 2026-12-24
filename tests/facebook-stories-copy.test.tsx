// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ items: [] as unknown[], release: null as unknown, reloads: [] as string[] }));
vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  useBrandData: () => ({ data: seen.items, failed: false, reload: async () => void seen.reloads.push("list") }),
  useJob: (_url: string, o: { pick: (d: object) => unknown }) => ({ data: o.pick(seen.release as object), failed: false, slow: false, reload: async () => void seen.reloads.push("post") }),
}));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC" }) }));
vi.mock("@/components/workspace/peek", async (original) => ({ ...(await original<object>()), usePeekTitle: () => {} }));
vi.mock("@/components/workspace/post-review/review-header", () => ({ ReviewHeader: () => null }));
vi.mock("@/components/workspace/post-date-field", () => ({ AddDateButton: () => null, PostDateRow: () => null, deletable: () => false }));
vi.mock("@/components/workspace/post-review/preview-section", async (original) => ({ ...(await original<object>()), PreviewSection: () => null }));
vi.mock("@/components/workspace/post-review/checks-section", () => ({ ChecksSection: () => null }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));
vi.mock("@/components/workspace/release-panel", async (original) => ({ ...(await original<object>()), ReleasePanel: () => null }));

import { ContentView } from "@/components/workspace/content-panels";

/** "Make a Facebook copy" on an opened Instagram story, and what an opened Facebook story says about changing it. */
const HOW = "To change the words, ask for changes. To change the pictures, change the Instagram story, delete this copy and copy again.";
const post = (over: object = {}) => ({
  id: "s1", title: "Oak story", channel: "INSTAGRAM_STORY", status: "APPROVED", scheduledFor: null, pillar: null, brief: {}, opportunity: null, publishIssue: null, publishError: null,
  latest: { version: 3, body: { frames: [{ headline: "New in" }] } }, ...over,
});
const facebook = { id: "fb1", channel: "FACEBOOK_STORY", status: "DRAFT_REVIEW", scheduledFor: null };
const view = (perms: string[]) => <ContentView base="/api/v1/workspaces/w/brands/b" perms={perms} id="s1" reelsOn={false} brandId="b" />;
const open = ({ item = {}, release = {}, perms = ["content.create"] }: { item?: object; release?: object; perms?: string[] } = {}) => {
  seen.items = [post(item)];
  seen.release = { decisions: [], attempts: [], alsoOn: [], facebookStories: true, ...release };
  return render(view(perms));
};
const button = () => screen.queryByRole("button", { name: "Make a Facebook copy" }) as HTMLButtonElement | null;
const json = (b: object, status: number) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
let sent: unknown[];
let answer: () => Response;
beforeEach(() => {
  sent = [];
  seen.reloads = [];
  answer = () => json({ id: "fb1", repeated: false }, 201);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return new Promise<Response>(() => {});
    sent.push([url, JSON.parse(String(init.body))]);
    return answer();
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Make a Facebook copy", () => {
  it("sends one request for the version shown, says what happens next and leads to the copy", async () => {
    const drawer = open();
    fireEvent.click(button()!);
    fireEvent.click(button()!);
    const link = await screen.findByRole("link", { name: "Open it" });
    expect(sent).toEqual([["/api/v1/workspaces/w/brands/b/content/s1", { action: "copyToFacebook", version: 3 }]]);
    expect(screen.getByText(/Facebook copy made\. It is being checked, then it waits for approval\./)).toBeTruthy();
    expect(link.getAttribute("href")).toBe("/calendar?post=fb1");
    expect(document.activeElement).toBe(link);
    expect(seen.reloads.sort()).toEqual(["list", "post"]);
    // The post read again lists the copy: the message stays, the button doesn't come back.
    seen.release = { ...(seen.release as object), alsoOn: [facebook] };
    drawer.rerender(view(["content.create"]));
    expect(screen.getByRole("link", { name: "Open it" })).toBeTruthy();
    expect(button()).toBeNull();
  });
  it("a copy that was there already is opened, not made again", async () => {
    answer = () => json({ id: "fb1", repeated: true }, 200);
    open();
    fireEvent.click(button()!);
    expect(await screen.findByText(/This story already had one on Facebook\. That one wasn’t changed\./)).toBeTruthy();
  });
  it.each<[string, Parameters<typeof open>[0]]>([
    ["stories are off", { release: { facebookStories: undefined } }],
    ["the person can't make posts", { perms: ["content.approve"] }],
    ["the group has its Facebook post", { release: { alsoOn: [facebook] } }],
    ["it is a Facebook story", { item: { channel: "FACEBOOK_STORY" } }],
    ["it is no story", { item: { channel: "INSTAGRAM_POST", latest: { version: 3, body: { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" } } } }],
    ["it has no draft yet", { item: { status: "PLANNED", latest: null } }],
  ])("isn't there when %s", (_why, o) => {
    open(o);
    expect(button()).toBeNull();
  });
  it("says why a story can't be copied yet; a published one can", () => {
    open({ item: { status: "DRAFT_REVIEW" } });
    expect(button()!.disabled).toBe(true);
    expect(screen.getByText("This story isn’t ready to copy: it must be waiting for approval or approved.")).toBeTruthy();
    cleanup();
    open({ item: { status: "PUBLISHED" } });
    expect(button()!.disabled).toBe(false);
  });
  it("shows the server's reason as it comes, and can be pressed again", async () => {
    const detail = "Frame 2's clip is 2 seconds long. Facebook needs at least 3.";
    answer = () => json({ title: "No", status: 409, detail, code: "story.clipShort" }, 409);
    open();
    fireEvent.click(button()!);
    expect((await screen.findByRole("alert")).textContent).toBe(detail);
    expect(button()!.disabled).toBe(false);
    expect(seen.reloads).toEqual([]);
  });
  it("a newer draft: says so and reads the story again", async () => {
    answer = () => json({ title: "No", status: 409, detail: "This story has a newer draft. Reload it, then copy it.", code: "story.stale" }, 409);
    open();
    fireEvent.click(button()!);
    expect((await screen.findByRole("alert")).textContent).toBe("This story has a newer draft, shown now. Check it, then copy it.");
    await waitFor(() => expect(seen.reloads.sort()).toEqual(["list", "post"]));
  });
});

describe("changing a story", () => {
  it("a Facebook story never sends anyone to the phone, also where stories are off", () => {
    open({ item: { channel: "FACEBOOK_STORY", status: "AWAITING_APPROVAL" }, release: { facebookStories: undefined } });
    expect(screen.getByText(`${HOW} The frames here are what you approve.`)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/on the phone/);
  });
  it.each(["APPROVED", "SCHEDULED", "PUBLISHED"])("a Facebook story that is %s: no advice that can't be followed", (status) => {
    open({ item: { channel: "FACEBOOK_STORY", status } });
    expect(screen.getByText("The frames here are what you approve.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/ask for changes|delete this copy|on the phone/);
  });
  it("once changes were asked for, only how to change the pictures", () => {
    open({ item: { channel: "FACEBOOK_STORY", status: "DRAFT_REVIEW", latest: { version: 3, body: { frames: [] }, review: { verdict: "CHANGES_REQUESTED", note: "Shorter" } } } });
    expect(screen.getByText("To change the pictures, change the Instagram story, delete this copy and copy again.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/To change the words/);
  });
  it("a link that came along isn't shown on a Facebook story, as it isn't posted; Instagram's is", () => {
    const latest = { version: 3, body: { frames: [], link: "https://oak.example/tables" } };
    open({ item: { channel: "FACEBOOK_STORY", latest } });
    expect(screen.queryByText("oak.example")).toBeNull();
    cleanup();
    open({ item: { latest } });
    expect(screen.getByRole("link", { name: /oak\.example/ })).toBeTruthy();
  });
  it("a rejected copy: it can only be made again", () => {
    open({ item: { channel: "FACEBOOK_STORY", status: "REJECTED" } });
    expect(screen.getByText("The approver rejected this story.")).toBeTruthy();
    expect(screen.getByText("Delete this copy, then copy the Instagram story again.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Edit the draft|on the phone/);
  });
  it("an Instagram story: as before", () => {
    open({ item: { status: "REJECTED" } });
    expect(screen.getByText("The approver rejected this post. Edit the draft to send it back through review.")).toBeTruthy();
    expect(screen.getByText("Edit it on the phone.")).toBeTruthy();
    expect(screen.getByText("Edit on the phone. The frames here are what you approve.")).toBeTruthy();
  });
});

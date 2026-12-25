// @vitest-environment jsdom
import { createRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ items: [] as unknown[], approve: false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/workspace/use-job", async (original) => ({ ...(await original<object>()), useBrandData: () => ({ data: seen.items, failed: false, reload: async () => undefined }) }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", failed: false }) }));
vi.mock("@/components/workspace/post-date-field", async (original) => ({ ...(await original<object>()), AddDateButton: () => null, PostDateRow: () => null, deletable: () => false }));
vi.mock("@/components/workspace/post-review/preview-section", async (original) => ({ ...(await original<object>()), PreviewSection: () => null }));
vi.mock("@/components/workspace/post-review/checks-section", async (original) => ({ ...(await original<object>()), ChecksSection: () => null }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));
vi.mock("@/components/workspace/release-panel", async (original) => {
  const { PeekSlot } = await import("@/components/workspace/peek");
  return { ...(await original<object>()), ReleasePanel: () => (seen.approve ? <PeekSlot to="footer"><button>Approve</button></PeekSlot> : null) };
});

import { ContentView } from "@/components/workspace/content-panels";
import { Peek } from "@/components/workspace/peek";
import { PostEditorPage } from "@/components/workspace/post-editor/post-editor-page";

let n = 0;
let id = "";
let thread: object;
const base = "/api/v1/workspaces/w/brands/b";
const item = (over: object = {}) => ({
  id, title: "Oak", channel: "INSTAGRAM_POST", status: "DRAFT_REVIEW", scheduledFor: null, pillar: null, brief: {}, opportunity: null, publishIssue: null, publishError: null,
  latest: { version: 1, body: { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" } }, ...over,
});
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));
let reads: string[];
beforeEach(() => {
  id = `d${++n}`;
  seen.items = [item()];
  seen.approve = false;
  thread = { messages: [], more: false, to: ["Cleo Check"], toKind: "owner", clients: [] };
  reads = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    reads.push(url);
    const body = url.endsWith("/messages") ? thread : url.includes("/content?id=") ? { items: seen.items } : null;
    return body ? new Response(JSON.stringify(body)) : new Promise<Response>(() => {});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const aside = createRef<HTMLElement>();
const drawer = (onClose = () => {}) => (
  <Peek open title="Oak" crumb="Post" onClose={onClose} onExited={() => {}} asideRef={aside}>
    <ContentView base={base} perms={[]} id={id} reelsOn={false} brandId="b" />
  </Peek>
);
const tell = () => screen.getByRole("button", { name: "Tell the team" });
const messageReads = () => reads.filter((u) => u === `${base}/content/${id}/messages`).length;

describe("Tell the team in the post's drawer", () => {
  it("comes after Approve, also when Approve appears later", async () => {
    const view = render(drawer());
    await settle();
    expect(tell().closest("[data-peek-footer-end]")).toBeTruthy();
    expect(document.querySelector("[data-peek-footer]")!.childNodes).toHaveLength(0);
    seen.approve = true;
    view.rerender(drawer());
    const approve = screen.getByRole("button", { name: "Approve" });
    expect(approve.compareDocumentPosition(tell()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the footer's second place is empty, so not shown, when there is nobody to tell", async () => {
    thread = { ...thread, to: [] };
    render(drawer());
    await settle();
    expect(document.querySelector("[data-peek-footer-end]")!.childNodes).toHaveLength(0);
  });

  it("the messages are a section of the post, first in its strip only when there are some", async () => {
    const view = render(drawer());
    await settle();
    expect(screen.queryByRole("button", { name: "Messages" })).toBeNull();
    view.unmount();
    id = `d${++n}`;
    seen.items = [item()];
    thread = { ...thread, messages: [{ id: "m", body: "Wrong size", at: "2026-12-25T10:42:00.000Z", by: "Vera Viewer", mine: false, byClient: false, gone: false, to: null, forClient: false, answerTo: null }] };
    render(drawer());
    await settle();
    expect(screen.getByText("Wrong size")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Sections" }).querySelector("button")!.textContent).toBe("Messages");
  });

  it("reads once, and again when the post's status changes", async () => {
    const view = render(drawer());
    await settle();
    expect(messageReads()).toBe(1);
    view.rerender(drawer());
    await settle();
    expect(messageReads()).toBe(1);
    seen.items = [item({ status: "APPROVED" })];
    view.rerender(drawer());
    await settle();
    expect(messageReads()).toBe(2);
  });

  it("reads them while the post itself is still being read, and not again when it arrives", async () => {
    const post = seen.items;
    seen.items = null as never;
    const view = render(drawer());
    await settle();
    expect(messageReads()).toBe(1);
    seen.items = post;
    view.rerender(drawer());
    await settle();
    expect(tell()).toBeTruthy();
    expect(messageReads()).toBe(1);
  });

  it("Escape closes the window and not the drawer", async () => {
    const close = vi.fn();
    render(drawer(close));
    await settle();
    fireEvent.click(tell());
    await settle();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});

describe("the full page editor", () => {
  const page = async (perms: string[]) => {
    render(<PostEditorPage workspaceId="w" brandId="b" postId={id} perms={perms} />);
    await settle();
    await settle();
  };
  it("gives someone whose role can't edit the button", async () => {
    await page(["brand.read"]);
    expect(screen.getByText(/Your role can't edit posts/)).toBeTruthy();
    expect(tell()).toBeTruthy();
  });
  it("doesn't for a post nobody can edit here", async () => {
    seen.items = [item({ status: "PUBLISHED" })];
    await page(["content.create"]);
    expect(screen.queryByRole("button", { name: "Tell the team" })).toBeNull();
    expect(messageReads()).toBe(0);
  });
});

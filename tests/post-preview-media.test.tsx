// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/calendar/p1/preview",
  useSearchParams: () => new URLSearchParams(""),
}));

import { PictureStage } from "@/components/workspace/picture-stage";
import { PostPreviewPage } from "@/components/workspace/post-preview/preview-page";

// jsdom has no matchMedia (the details panel reads it once).
window.matchMedia ??= ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

afterEach(() => {
  cleanup();
  m.request.mockReset();
});

const img = () => screen.getByRole("img", { name: /^Picture 1 of 1/ }) as HTMLImageElement;

describe("PictureStage links", () => {
  const stage = (url: string, nonce?: number) => (
    <PictureStage pictures={[{ key: "w/b/a.jpg", url }]} at={0} onAt={() => undefined} failed={new Set()} onFailed={() => undefined} frame="" label="Pictures" nonce={nonce} />
  );

  it("keeps the held link and the same element when a poll brings a new link for the same picture", () => {
    const { rerender } = render(stage("https://s.example/w/b/a.jpg?sig=1"));
    const first = img();
    rerender(stage("https://s.example/w/b/a.jpg?sig=2"));
    expect(img()).toBe(first);
    expect(img().getAttribute("src")).toBe("https://s.example/w/b/a.jpg?sig=1");
  });

  it("takes the new link when the caller says it re-signed (nonce)", () => {
    const { rerender } = render(stage("https://s.example/w/b/a.jpg?sig=1", 0));
    rerender(stage("https://s.example/w/b/a.jpg?sig=2", 1));
    expect(img().getAttribute("src")).toBe("https://s.example/w/b/a.jpg?sig=2");
  });
});

describe("Post Preview media errors", () => {
  const response = (sig: number) => ({
    item: { id: "p1", title: "Oak", channel: "INSTAGRAM_POST", status: "AWAITING_APPROVAL", studio: false, scheduledFor: null, plannedBoardName: null, connectionId: null },
    brandName: "Oak & Co",
    accounts: [],
    versions: [{ version: 1, state: "none" }],
    attempts: [],
    version: {
      version: 1, state: "none", latest: true, quality: null, readiness: null, timeZone: "UTC", text: "Hi", frames: [], story: null, video: null,
      fields: { platform: "instagram", format: "feed", caption: "Hi", altText: "", pictures: ["w/b/a.jpg"], videoKey: null },
      pictures: [{ key: "w/b/a.jpg", url: `https://s.example/w/b/a.jpg?sig=${sig}` }],
    },
  });

  it("an expired link is signed again once and shown; a second failure shows the placeholder", async () => {
    m.request.mockResolvedValueOnce(response(1)).mockResolvedValueOnce(response(2));
    render(<PostPreviewPage workspaceId="w" brandId="b" postId="p1" perms={["brand.read"]} />);
    await waitFor(() => expect(img().getAttribute("src")).toContain("sig=1"));
    await act(async () => fireEvent.error(img()));
    await waitFor(() => expect(img().getAttribute("src")).toContain("sig=2"));
    expect(m.request).toHaveBeenCalledTimes(2);
    await act(async () => fireEvent.error(img()));
    expect(await screen.findByRole("img", { name: "Picture 1 couldn't be shown" })).toBeTruthy();
    expect(m.request).toHaveBeenCalledTimes(2);
  });

  it.each([["SCHEDULED", "schedule", "Scheduled"], ["AWAITING_APPROVAL", "approval", "Waiting for approval"], ["REJECTED", "approval", "Not approved"], ["APPROVED", "manual", "By hand"]])("%s isn't called blocked", async (status, code, says) => {
    const r = response(1);
    m.request.mockResolvedValueOnce({ ...r, item: { ...r.item, status }, version: { ...r.version, readiness: { ready: false, blockers: [{ code, message: "Cancel it first" }] } } });
    render(<PostPreviewPage workspaceId="w" brandId="b" postId="p1" perms={["brand.read"]} />);
    const term = await screen.findByText("Publishing");
    expect(term.nextElementSibling?.textContent).toBe(says);
    expect(screen.queryByText(/Publishing blocked/)).toBeNull();
  });

  it("an X post over 280: its details show the count and the X Premium note, not as an error", async () => {
    const r = response(1);
    const text = "x".repeat(281);
    m.request.mockResolvedValueOnce({ ...r, item: { ...r.item, channel: "X_POST" }, version: { ...r.version, text, pictures: [], fields: { platform: "x", text, picture: null, pictures: [] } } });
    render(<PostPreviewPage workspaceId="w" brandId="b" postId="p1" perms={["brand.read"]} />);
    expect((await screen.findByText("281 / 280 characters")).className).not.toContain("text-destructive");
    expect(screen.getByText("Over 280 characters needs X Premium.")).toBeTruthy();
  });

  it("says what blocks publishing beside the post, and reads the brief and checks only when their tab is opened", async () => {
    const r = response(1);
    const readiness = { ready: false, blockers: [{ code: "approval", message: "Only an approved version can be published" }, { code: "account", message: "Connect Instagram first" }] };
    m.request.mockResolvedValueOnce({ ...r, version: { ...r.version, readiness } });
    render(<PostPreviewPage workspaceId="w" brandId="b" postId="p1" perms={["brand.read"]} />);
    expect(await screen.findByText("Connect Instagram first")).toBeTruthy();
    expect(screen.queryByText("Only an approved version can be published")).toBeNull();
    expect(screen.getByText("Blocked: 1 reason")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));
    expect(screen.getByRole("tabpanel").textContent).toContain("Hi");
    expect(m.request).toHaveBeenCalledTimes(1);

    m.request.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("tab", { name: "Checks" }));
    const retry = await screen.findByRole("button", { name: /try again|retry/i });
    const post = { id: "p1", brief: { keyMessage: "Oak lasts" }, products: [], latest: { version: 1, check: { overall: "WARN", results: [{ check: "Tone", status: "warn", note: "A little stiff" }] } } };
    m.request.mockResolvedValueOnce({ items: [post] });
    fireEvent.click(retry);
    expect(await screen.findByText("A little stiff")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Brief" }));
    expect(screen.getByText("Oak lasts")).toBeTruthy();
    expect(m.request).toHaveBeenCalledTimes(3);
  });
});

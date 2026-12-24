// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", set: true, known: true, failed: false, retry: () => {} }) }));

import { PostPreviewPage } from "@/components/workspace/post-preview/preview-page";
import { ReleasePanel } from "@/components/workspace/release-panel";
import { byHandSteps } from "@/shared";

/** Posting a story by hand, finishing one that is partly out, and its full preview: Facebook's beside Instagram's. */
const OFF = "Posting to Facebook stories is switched off for this workspace.";
const off = { readiness: { ready: false, blockers: [{ code: "off", message: OFF, action: null }] } };
const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
let n = 0;
let base = "";
let view: object;
let sent: unknown[];
let answer: () => Response;
beforeEach(() => {
  base = `/api/v1/workspaces/h${++n}/brands/b`; // useJob keeps each URL's last answer
  sent = [];
  answer = () => json(view);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return json(view);
    sent.push(JSON.parse(String(init.body)));
    return answer();
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ALL = ["content.create", "content.approve", "publish.execute", "content.download"];
const panel = (channel: string, over: object = {}, status = "APPROVED", perms = ALL) => {
  view = {
    latestVersion: 1, approvalValid: true, approveRefusal: null,
    requirements: { provider: channel === "FACEBOOK_STORY" ? "META" : "INSTAGRAM", needsImage: false, minImages: 0, maxImages: 0, needsVideo: false, needsBoard: false, frames: [3, 5] },
    accounts: [{ id: "c1", displayName: "Oak Page" }], decisions: [], attempts: [], productIssues: [], campaign: null, scheduledFor: null, ...over,
  };
  return render(<ReleasePanel base={base} id="s1" channel={channel} status={status} version={1} qualityBlocked={false} perms={perms} onChanged={() => {}} />);
};
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const steps = () => screen.queryAllByRole("listitem").map((li) => li.textContent);

describe("by hand", () => {
  it("Facebook: its own steps, no link to fill in, and posted without one", async () => {
    panel("FACEBOOK_STORY");
    fireEvent.click(await screen.findByRole("button", { name: "I posted it" }));
    expect(steps()).toEqual([...byHandSteps("FACEBOOK_STORY")]);
    expect(screen.queryByLabelText(/Story link/)).toBeNull();
    await waitFor(() => expect(sent).toEqual([{ action: "postedByHand" }]));
  });
  it("Instagram: as before, with its link", async () => {
    panel("INSTAGRAM_STORY");
    fireEvent.change(await screen.findByLabelText("Story link (optional)"), { target: { value: "https://www.instagram.com/stories/oak/1/" } });
    expect(screen.getByRole("heading", { name: "Or post it by hand" })).toBeTruthy();
    expect(steps()).toEqual([...byHandSteps()]);
    fireEvent.click(button("I posted it")!);
    await waitFor(() => expect(sent).toEqual([{ action: "postedByHand", url: "https://www.instagram.com/stories/oak/1/" }]));
  });
  it("switched off: says so, offers no publishing, and everything to post it by hand", async () => {
    panel("FACEBOOK_STORY", off);
    expect(await screen.findByText(new RegExp(OFF.replace(".", "\\.")))).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Post it by hand" })).toBeTruthy();
    for (const name of ["Download frames", "I posted it", "Post by hand"]) expect(button(name), name).toBeTruthy();
    expect(button(/Publish|Schedule/)).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });
  it("switched off, for someone who can only download: the frames", async () => {
    panel("FACEBOOK_STORY", off, "APPROVED", ["content.download"]);
    expect(await screen.findByRole("button", { name: "Download frames" })).toBeTruthy();
    expect(button("I posted it")).toBeNull();
    expect(screen.queryByText(/^Post by hand ·/)).toBeNull();
    cleanup();
    base = `${base}2`;
    panel("FACEBOOK_STORY", { ...off, byHand: true, scheduledFor: "2027-01-08T09:00:00Z" }, "APPROVED", ["content.download"]);
    expect(await screen.findByText(/^Post by hand · .*8 Jan/)).toBeTruthy();
  });
});

describe("a rejected story", () => {
  const EDIT = "Rejected. Editing the draft sends it back through review.";
  it("Facebook: nothing about editing it, which nobody can", async () => {
    panel("FACEBOOK_STORY", { approvalValid: false }, "REJECTED");
    expect(await screen.findByText("Rejected.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Editing the draft/);
  });
  it("Instagram: as before", async () => {
    panel("INSTAGRAM_STORY", { approvalValid: false }, "REJECTED");
    expect(await screen.findByText(EDIT)).toBeTruthy();
  });
});

describe("a story that is partly out, with stories switched off", () => {
  const attempt = (status: string) => ({ id: "a1", status, provider: "META", account: "Oak Page", runAt: "2027-01-05T09:00:00Z", publishedAt: null, externalUrl: null, error: null, by: "Asha", frames: 4, progress: [{ i: 0, state: "published" }, { i: 1, state: "published" }] });
  const noByHand = () => {
    for (const name of ["Download frames", "I posted it", "Post by hand"]) expect(button(name), name).toBeNull();
  };
  it("no tools to post it all by hand; Post the rest shows the server's refusal, Mark as done works", async () => {
    const detail = "2 of 4 frames are already on Facebook. The other 2 can't be posted while Facebook stories are switched off. Don't post the whole story again. Wait, or mark it as done.";
    panel("FACEBOOK_STORY", { ...off, attempts: [attempt("PARTIAL")] }, "SCHEDULED");
    answer = () => json({ title: "No", status: 409, detail, code: "channel.off" }, 409);
    fireEvent.click(await screen.findByRole("button", { name: "Post the rest" }));
    expect((await screen.findByRole("alert")).textContent).toBe(detail);
    noByHand();
    answer = () => json(view);
    fireEvent.click(button("Mark as done")!);
    fireEvent.click(button("Yes, leave the rest unposted")!);
    await waitFor(() => expect(sent).toEqual([{ action: "postRest", attemptId: "a1" }, { action: "markDone", attemptId: "a1" }]));
  });
  it("the rest still booked: only Cancel the schedule", async () => {
    panel("FACEBOOK_STORY", { ...off, attempts: [attempt("SCHEDULED")] }, "SCHEDULED");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel the schedule" }));
    await waitFor(() => expect(sent).toEqual([{ action: "cancel", attemptId: "a1" }]));
    expect(button(/Post the rest|Mark as done/)).toBeNull();
    noByHand();
  });
  it("Instagram's booked story: the button as before", async () => {
    panel("INSTAGRAM_STORY", { attempts: [{ ...attempt("SCHEDULED"), provider: "INSTAGRAM" }] }, "SCHEDULED");
    expect(await screen.findByRole("button", { name: "Cancel" })).toBeTruthy();
  });
});

describe("the full preview", () => {
  it.each(["facebook", "instagram"])("a story on %s has no text to copy or read", async (platform) => {
    const fields = platform === "facebook" ? { platform, field: "description", text: "", picture: null, pictures: [], format: "story", videoKey: null } : { platform, format: "story", caption: null, altText: null, pictures: [], videoKey: null };
    view = {
      item: { id: "s1", title: "Oak", channel: `${platform.toUpperCase()}_STORY`, status: "APPROVED", studio: false, scheduledFor: null, plannedBoardName: null, connectionId: null },
      brandName: "Oak & Co", accounts: [], versions: [{ version: 1, state: "approvedCurrent" }], attempts: [], byHand: false,
      version: { version: 1, state: "approvedCurrent", latest: true, quality: null, readiness: { ready: true, blockers: [] }, timeZone: "UTC", text: "", frames: [], story: null, video: null, pictures: [], fields },
    };
    render(<PostPreviewPage workspaceId={`p${n}`} brandId="b" postId="s1" perms={[]} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Content" }));
    expect(await screen.findByText("A story posts its frames only: it has no text.")).toBeTruthy();
    expect(button("Copy text")).toBeNull();
  });
});

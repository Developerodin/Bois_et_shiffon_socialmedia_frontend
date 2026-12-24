// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ items: [] as unknown[], release: null as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  useBrandData: () => ({ data: seen.items, failed: false, reload: async () => {} }),
  useJob: (_url: string, o: { pick: (d: object) => unknown }) => ({ data: o.pick(seen.release as object), failed: false, slow: false, reload: async () => {} }),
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
import { DraftEditor } from "@/components/workspace/draft-editor";
import { editorRefusal } from "@/components/workspace/post-editor/editor-access";
import { previewKind } from "@/components/workspace/post-review/preview-section";
import { isStoryChannel, postCardDetails } from "@/lib/post-card";

// A story's draft has frames: no caption, hashtags, slides or script. A page that takes it for a text post breaks on it.
const story = (channel: string) => ({
  id: "s1", title: "Oak story", channel, status: "AWAITING_APPROVAL", scheduledFor: null, pillar: null, brief: {}, opportunity: null, publishIssue: null, publishError: null,
  firstFrameUrl: "https://cdn.example/frame1.jpg", latest: { version: 1, body: { frames: [{ headline: "New in" }] } },
});
afterEach(cleanup);

describe.each(["INSTAGRAM_STORY", "FACEBOOK_STORY"])("%s", (channel) => {
  const item = story(channel) as never;
  it("opens in the drawer with its frames, not as a text draft", () => {
    seen.items = [item];
    seen.release = { decisions: [], attempts: [] };
    render(<ContentView base="/api/v1/workspaces/w/brands/b" perms={["content.create", "content.approve"]} id="s1" reelsOn={false} brandId="b" />);
    expect(screen.getByRole("heading", { name: /^Story v1/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
  });
  it("has no text editor or picture stage, and its card shows the first frame", () => {
    render(<DraftEditor url="/x" item={item} onCancel={() => {}} onSaved={() => {}} />);
    expect(screen.getByText(channel === "FACEBOOK_STORY" ? "To change the words, ask for changes. To change the pictures, change the Instagram story, delete this copy and copy again." : "Stories are edited on the phone.")).toBeTruthy();
    expect([editorRefusal(item, ["content.create"]), previewKind(item), postCardDetails(item).thumb]).toEqual(["story", "none", "https://cdn.example/frame1.jpg"]);
  });
});

it("only the two stories are stories", () => {
  expect(["INSTAGRAM_STORY", "FACEBOOK_STORY", "INSTAGRAM_REEL", "FACEBOOK_REEL", "FACEBOOK_POST", "NEW_ONE"].filter(isStoryChannel)).toEqual(["INSTAGRAM_STORY", "FACEBOOK_STORY"]);
});

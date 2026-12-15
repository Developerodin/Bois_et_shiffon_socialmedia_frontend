// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The props the view last gave the draft and the release panel (both stand-ins below).
const seen = vi.hoisted(() => ({ draft: null as null | { onSaved: () => void }, ownSaveFrom: undefined as number | null | undefined }));
const list = vi.hoisted(() => ({ items: [] as unknown[] }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  useBrandData: () => ({ data: list.items, failed: false, reload: async () => {} }),
  useJob: () => ({ data: null, failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC" }) }));
vi.mock("@/components/workspace/peek", async (original) => ({ ...(await original<object>()), usePeekTitle: () => {} }));
vi.mock("@/components/workspace/post-review/review-header", () => ({ ReviewHeader: () => null }));
vi.mock("@/components/workspace/post-date-field", () => ({ AddDateButton: () => null, PostDateRow: () => null, removable: () => false }));
vi.mock("@/components/workspace/post-review/preview-section", () => ({ PreviewSection: () => null, previewKind: () => "none" }));
vi.mock("@/components/workspace/post-review/brief-section", () => ({ BriefSection: () => null }));
vi.mock("@/components/workspace/post-review/checks-section", () => ({ ChecksSection: () => null }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));
vi.mock("@/components/workspace/post-review/draft-section", () => ({
  DraftSection: (p: { onSaved: () => void }) => {
    seen.draft = p;
    return null;
  },
}));
vi.mock("@/components/workspace/release-panel", async (original) => ({
  ...(await original<object>()),
  ReleasePanel: (p: { ownSaveFrom: number | null }) => {
    seen.ownSaveFrom = p.ownSaveFrom;
    return null;
  },
}));

import { ContentView } from "@/components/workspace/content-panels";

/**
 * The person's own save in the draft editor (DraftSection.onSaved) records the version it was made against, so Approve
 * moves its pin to the new version (ReleasePanel ownSaveFrom) instead of announcing "vN+1 arrived".
 */
const post = { id: "p1", title: "Oscar", channel: "INSTAGRAM_POST", status: "DRAFT_REVIEW", scheduledFor: null, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest: { version: 3, body: { caption: "Hello" } } };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  seen.draft = null;
  seen.ownSaveFrom = undefined;
  list.items = [post];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ContentView: the draft editor's own save", () => {
  it("passes no own save to the release panel until the person saves, then the version the save was made against", () => {
    render(<ContentView base="/api/v1/workspaces/w/brands/b" perms={["content.create"]} id="p1" reelsOn={false} brandId="b" />);
    expect(seen.ownSaveFrom).toBeNull();
    expect(seen.draft).not.toBeNull();
    act(() => seen.draft!.onSaved());
    expect(seen.ownSaveFrom).toBe(3);
  });
});

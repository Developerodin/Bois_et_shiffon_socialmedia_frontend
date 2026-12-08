import { describe, expect, it } from "vitest";
import { mediaFailure } from "@/components/workspace/post-preview/preview-page";
import { readDraft, versionLabel } from "@/components/workspace/post-preview/types";

const route = { workspaceId: "w", brandId: "b", postId: "p" };
const draft = { ...route, baseVersion: 3, channel: "INSTAGRAM_POST", body: { caption: "x" }, savedAt: "2026-12-08T10:00:00Z" };

describe("Post Preview", () => {
  it("re-signs once after a media error, then shows the placeholder", () => {
    expect(mediaFailure(false)).toBe("resign");
    expect(mediaFailure(true)).toBe("placeholder");
  });

  it("labels versions: approved and publishing, approved earlier, not approved, unsaved", () => {
    expect(versionLabel({ state: "approvedCurrent", latest: true }, false).text).toBe("Approved, publishes");
    expect(versionLabel({ state: "approvedEarlier", latest: false }, false).text).toBe("Approved earlier, superseded");
    expect(versionLabel({ state: "none", latest: true }, false).text).toBe("Not approved");
    expect(versionLabel({ state: "none", latest: false }, false).text).toBe("Older draft, not approved");
    // An unsaved draft is never labelled saved or approved, whatever version it was based on.
    expect(versionLabel({ state: "approvedCurrent", latest: true }, true).text).toBe("Unsaved");
  });

  it("takes an unsaved draft only for this route's workspace, brand and post", () => {
    expect(readDraft(JSON.stringify(draft), route)).toEqual(draft);
    expect(readDraft(JSON.stringify({ ...draft, postId: "other" }), route)).toBeNull();
    expect(readDraft(JSON.stringify({ ...draft, brandId: "other" }), route)).toBeNull();
    expect(readDraft(JSON.stringify({ ...draft, workspaceId: "other" }), route)).toBeNull();
    expect(readDraft(JSON.stringify({ ...draft, body: [] }), route)).toBeNull();
    expect(readDraft("not json", route)).toBeNull();
    expect(readDraft(null, route)).toBeNull();
  });
});

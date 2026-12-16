import { describe, expect, it } from "vitest";
import { mediaFailure } from "@/components/workspace/post-preview/preview-page";
import { readDraft, versionLabel } from "@/components/workspace/post-preview/types";

const route = { workspaceId: "w", brandId: "b", postId: "p" };
const draft = { ...route, baseVersion: 3, channel: "INSTAGRAM_POST", body: { caption: "x" }, savedAt: "2026-12-08T10:00:00Z" };

const VERSIONS = [{ version: 3, state: "none" as const }, { version: 1, state: "approvedEarlier" as const }];

describe("Post Preview", () => {
  it("re-signs once after a media error, then shows the placeholder", () => {
    expect(mediaFailure(false)).toBe("resign");
    expect(mediaFailure(true)).toBe("placeholder");
  });

  it("labels versions: approved and publishing, approved earlier, not approved, unsaved", () => {
    expect(versionLabel({ version: 3, state: "approvedCurrent", latest: true }, false, VERSIONS).text).toBe("Approved, publishes");
    expect(versionLabel({ version: 1, state: "approvedEarlier", latest: false }, false, VERSIONS).text).toBe("On hold: v3 is newer");
    expect(versionLabel({ version: 3, state: "none", latest: true }, false, VERSIONS).text).toBe("Not approved");
    expect(versionLabel({ version: 1, state: "none", latest: false }, false, VERSIONS).text).toBe("Older draft, not approved");
    // The latest is a copy of it: on hold unless the copy kept its approval.
    const copy = (state: "approvedCurrent" | "none") => versionLabel({ version: 1, state: "approvedEarlier", latest: false }, false, [{ version: 4, state, from: 1 }]).text;
    expect(copy("approvedCurrent")).toBe("Approval kept in v4");
    expect(copy("none")).toBe("On hold: v4 is newer");
    // An unsaved draft is never labelled saved or approved, whatever version it was based on.
    expect(versionLabel({ version: 3, state: "approvedCurrent", latest: true }, true, VERSIONS).text).toBe("Unsaved");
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

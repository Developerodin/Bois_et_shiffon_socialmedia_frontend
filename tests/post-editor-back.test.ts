import { describe, expect, it } from "vitest";
import { editorBack, editorHome, postEditorHref } from "@/components/workspace/post-editor/editor-access";

describe("the full-page editor returns to where it was opened", () => {
  it("names the Overview in the editor's address only when opened from there", () => {
    expect(postEditorHref("a b")).toBe("/calendar/a%20b/edit");
    expect(postEditorHref("a b", "overview")).toBe("/calendar/a%20b/edit?from=overview");
  });

  it("goes back to the Overview's drawer only for the whitelisted value, else to the Calendar's", () => {
    expect(editorBack("p/1", "overview")).toBe("/?post=p%2F1");
    for (const from of [undefined, "calendar", "//evil.example", "https://x", ["overview"], "Overview", ""]) {
      expect(editorBack("p/1", from), JSON.stringify(from)).toBe("/calendar?post=p%2F1");
    }
  });

  it("a missing post goes back to the page it was opened from", () => {
    expect(editorHome("overview")).toBe("/");
    for (const from of [undefined, "calendar", "//evil.example", ["overview"]]) expect(editorHome(from)).toBe("/calendar");
  });
});

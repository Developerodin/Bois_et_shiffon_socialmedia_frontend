// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DraftEditor, type UnsavedDraft } from "@/components/workspace/draft-editor";
import type { ContentItem } from "@/components/workspace/content-panels";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const post = (channel: string, body: object) =>
  ({ id: "p1", title: "Oak", channel, status: "AWAITING_APPROVAL", scheduledFor: null, latest: { version: 2, packageHash: "h", body: { caption: "Oak table.", ...body }, photoUrls: [] } }) as unknown as ContentItem;

/** The editor, and the draft it last handed to the Post Preview. */
function edit(item: ContentItem) {
  const seen: { draft?: UnsavedDraft } = {};
  render(<DraftEditor page url="/b/content/p1" item={item} onSaved={() => {}} onCancel={() => {}} preview={(_posted, draft) => ((seen.draft = draft), null)} />);
  return seen;
}

describe("the draft the editor hands to the Post Preview", () => {
  it("carries a YouTube post's settings as typed, the same ones Save sends", async () => {
    const seen = edit(post("YOUTUBE_VIDEO", { videoKey: "w/b/clip.mp4", youtube: { title: "Saved title", privacy: "public", madeForKids: false, tags: ["oak"] } }));
    fireEvent.change(screen.getByLabelText("Video title"), { target: { value: "Edited title" } });
    fireEvent.change(screen.getByLabelText("Who can watch it"), { target: { value: "unlisted" } });
    fireEvent.change(screen.getByLabelText(/^Tags/), { target: { value: "oak, table" } });
    expect(seen.draft).toMatchObject({ baseVersion: 2, body: { videoKey: "w/b/clip.mp4", youtube: { title: "Edited title", privacy: "unlisted", madeForKids: false, tags: ["oak", "table"] } } });

    const draft = seen.draft!;
    const send = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", send);
    fireEvent.submit(screen.getByRole("form", { name: "Edit draft" }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    const sent = JSON.parse(String(send.mock.calls[0]![1]!.body)) as { action: string; body: { youtube: unknown } };
    expect(sent.action).toBe("edit");
    expect(draft.body.youtube).toEqual(sent.body.youtube);
  });

  it("has no YouTube settings on another channel", () => {
    expect(edit(post("INSTAGRAM_POST", {})).draft!.body).not.toHaveProperty("youtube");
  });
});

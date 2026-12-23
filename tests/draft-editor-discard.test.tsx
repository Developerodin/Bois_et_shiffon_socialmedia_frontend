// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DraftEditor } from "@/components/workspace/draft-editor";
import type { ContentItem } from "@/components/workspace/content-panels";

/** Cancel with unsaved edits asks once; edits made after that are never dropped without asking again. */
const item = { id: "p1", title: "Oak", channel: "LINKEDIN_POST", status: "AWAITING_APPROVAL", scheduledFor: null, latest: { version: 2, packageHash: "h", body: { caption: "Oak table." }, photoUrls: [] } } as unknown as ContentItem;
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each([["the full page", true], ["the drawer", false]])("Discard changes on %s", (_where, page) => {
  const open = () => {
    const left = vi.fn();
    render(<DraftEditor page={page} url="/b/content/p1" item={item} onSaved={() => {}} onCancel={left} />);
    return left;
  };

  it("leaves on the second press, with no edit between", () => {
    const left = open();
    type(/^Caption/, "Oak, edited.");
    press("Cancel");
    expect(left).not.toHaveBeenCalled();
    press("Discard changes");
    expect(left).toHaveBeenCalledTimes(1);
  });

  it("asks again after another edit, also one typed back to how it was", () => {
    const left = open();
    type(/^Caption/, "Oak, edited.");
    press("Cancel");
    type(/^Hashtags/, "#oak");
    press("Cancel");
    expect(left).not.toHaveBeenCalled();
    type(/^Hashtags/, "#oak ");
    type(/^Hashtags/, "#oak");
    press("Cancel");
    expect(left).not.toHaveBeenCalled();
  });

  it("asks again after a save that failed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500, headers: { "content-type": "application/json" } })));
    const left = open();
    type(/^Caption/, "Oak, edited.");
    press("Cancel");
    press("Save as v3");
    await screen.findByRole("alert");
    press("Cancel");
    expect(left).not.toHaveBeenCalled();
  });
});

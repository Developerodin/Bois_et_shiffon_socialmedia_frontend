// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PageError from "@/app/error";
import { OpenUnsavedPreview } from "@/components/workspace/post-preview/open-unsaved";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Preview of an unsaved draft", () => {
  it("says so and opens no tab when the browser can't store the draft", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<OpenUnsavedPreview workspaceId="w" brandId="b" postId="p" channel="X_POST" draft={{ baseVersion: 1, body: {} } as never} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't hand the draft/);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("a page that failed to render", () => {
  const tryAgain = (error: Error) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    render(<PageError error={error} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    return { reset: reset.mock.calls.length, reload: reload.mock.calls.length };
  };
  it("loads the page afresh when its code is gone since a release, else renders again", () => {
    expect(tryAgain(Object.assign(new Error("Loading chunk 7 failed"), { name: "ChunkLoadError" }))).toEqual({ reset: 0, reload: 1 });
    cleanup();
    expect(tryAgain(new Error("other"))).toEqual({ reset: 1, reload: 0 });
  });
});

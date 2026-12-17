// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlsoOnChannel } from "@/components/workspace/post-editor/also-on-channel";
import type { ContentItem } from "@/components/workspace/content-panels";

/** The editor's Channels row: an Instagram post on Facebook too, and the other way round. */
let bodies: unknown[];
beforeEach(() => {
  bodies = [];
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ id: "copy", repeated: false }), { status: 201, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const show = (channel: string, o: { waits?: boolean; brief?: object } = {}) =>
  render(<AlsoOnChannel url="/b/content/p1" item={{ id: "p1", channel, brief: o.brief ?? {}, latest: { version: 4 } } as unknown as ContentItem} waits={!!o.waits} />);

describe("AlsoOnChannel", () => {
  it.each([["INSTAGRAM_CAROUSEL", "Facebook"], ["FACEBOOK_POST", "Instagram"]])("%s: adds %s from the saved draft, then links to it", async (channel, other) => {
    show(channel);
    fireEvent.click(screen.getByRole("button", { name: `Add ${other}` }));
    expect((await screen.findByRole("link", { name: "Open it" })).getAttribute("href")).toBe("/calendar?post=copy");
    expect(bodies).toEqual([{ action: "addChannel", version: 4 }]);
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("waits for unsaved changes", () => {
    show("INSTAGRAM_POST", { waits: true });
    expect((screen.getByRole("button", { name: "Add Facebook" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Save your changes first/)).toBeTruthy();
  });
  it("a reel is marked, and unmarked", async () => {
    show("INSTAGRAM_REEL");
    fireEvent.click(screen.getByRole("button", { name: "Add Facebook" }));
    await waitFor(() => expect(screen.getByText("Instagram Reel + FB")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Remove Facebook" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "addChannel", off: false }, { action: "addChannel", off: true }]));
  });
  it("nothing on other channels", () => expect(show("X_POST").container.innerHTML).toBe(""));
});

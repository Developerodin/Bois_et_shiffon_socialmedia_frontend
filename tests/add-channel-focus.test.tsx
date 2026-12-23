// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC" }) }));

import { AlsoOnChannel } from "@/components/workspace/post-editor/also-on-channel";
import type { ContentItem } from "@/components/workspace/content-panels";

/** Where the keyboard goes once Add channel's window closes. */
const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
let others: string[] = [];
let n = 0;
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (init?.body ? json({ id: "copy", repeated: false }, 201) : url.endsWith("/summary") ? json({ channels: [] }) : json({ alsoOn: others.map((channel) => ({ id: channel, channel, status: "APPROVED", scheduledFor: null })) }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const open = async () => {
  render(<AlsoOnChannel url={`/f${++n}/content/p1`} item={{ id: "p1", status: "APPROVED", channel: "INSTAGRAM_POST", brief: {}, latest: { version: 4, body: { caption: "Oak.", hashtags: [], photoKeys: ["w/b/1.jpg"] }, photoUrls: [] } } as unknown as ContentItem} waits={false} />);
  await waitFor(() => expect(screen.queryAllByRole("link")).toHaveLength(others.length));
  const add = screen.getByRole("button", { name: "Add channel" });
  add.focus();
  fireEvent.keyDown(add, { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
  await screen.findByRole("dialog");
};

it("goes back to Add channel, cancelled or added", async () => {
  others = [];
  await open();
  screen.getByRole("button", { name: "Cancel" }).focus();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(document.activeElement?.textContent).toContain("Add channel"));
  cleanup();
  await open();
  screen.getByRole("button", { name: "Add Threads" }).focus();
  fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
  await screen.findByRole("link", { name: "Open it" });
  await waitFor(() => expect(document.activeElement?.textContent).toContain("Add channel"));
});

it("with no channel left to add, goes to the post just made", async () => {
  others = ["FACEBOOK_POST", "LINKEDIN_POST", "X_POST", "PINTEREST_PIN"];
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
  const made = await screen.findByRole("link", { name: "Open it" });
  await waitFor(() => expect(document.activeElement).toBe(made));
});

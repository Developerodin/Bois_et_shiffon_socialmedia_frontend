// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** A LinkedIn post in the approval and publishing panel, and LinkedIn on the Social page: with a Page, with a broken one and without. */
const m = vi.hoisted(() => ({ data: null as unknown, answer: {} as object, request: vi.fn() }));
vi.mock("@/components/workspace/use-job", async (original) => ({ ...(await original<object>()), useJob: () => ({ data: m.data, failed: false, slow: false, reload: async () => {} }) }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandTimes: () => ({ zone: "UTC", zones: { brand: "UTC", viewer: "UTC" }, viewer: "UTC", fmt: () => "" }) }));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: m.request }));

import type { Connection } from "@/components/settings/api";
import { ChannelConnection } from "@/components/social/channel-connection";
import { ReleasePanel } from "@/components/workspace/release-panel";

const onChanged = vi.fn();
const show = (provider: string | null, accounts: { id: string; displayName: string }[], perms = ["publish.execute", "content.download"]) => {
  m.data = {
    latestVersion: 1, approvalValid: true, approveRefusal: null, approvalBlockers: null, date: { timeZone: "UTC" },
    requirements: { provider, needsImage: false, minImages: 0, maxImages: 10, needsVideo: false, needsBoard: false },
    accounts, decisions: [], attempts: [], productIssues: [], campaign: null,
  };
  render(<ReleasePanel base="/b" id="p1" channel="LINKEDIN_POST" status="APPROVED" version={1} packageHash="h" qualityBlocked={false} perms={perms} onChanged={onChanged} />);
};
const PAGES = [{ id: "a", displayName: "Oak" }, { id: "b", displayName: "Oak Outlet" }];
beforeEach(() => m.request.mockImplementation(async () => m.answer));
afterEach(() => {
  cleanup();
  m.request.mockReset();
  m.answer = {};
});

it("with Pages connected: the Page is chosen and published to, and posting by hand stays possible", async () => {
  show("LINKEDIN", PAGES);
  expect(screen.getByRole("group", { name: "LinkedIn account" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Copy/ })).toBeTruthy();
  expect(screen.queryByText(/This format is posted by hand/)).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Oak Outlet" }));
  fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
  fireEvent.click(screen.getByRole("button", { name: /Oak Outlet/ }));
  await waitFor(() => expect(m.request).toHaveBeenCalled());
  expect(JSON.parse(m.request.mock.calls[0]![1].body)).toMatchObject({ action: "publish", connectionId: "b" });
});

it("keeps what the server warned about the booking on screen", async () => {
  m.answer = { warnings: [{ code: "loginEnds", message: "Oak's login ends on 20 December, before this post goes out." }] };
  show("LINKEDIN", PAGES.slice(0, 1));
  fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
  fireEvent.click(screen.getByRole("button", { name: /Oak/ }));
  expect((await screen.findByText(/login ends on 20 December/)).getAttribute("role")).toBe("status");
});

it("a Page that needs reconnecting says so, not that LinkedIn is by hand", () => {
  show("LINKEDIN", []);
  expect(screen.getByText(/The LinkedIn account needs reconnecting before this can publish/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Reconnect" })).toBeTruthy();
});

it("without a Page, or from a server that can't post there: by hand, as before", () => {
  show(null, []);
  expect(screen.getByText(/This format is posted by hand/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Copy/ })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Reconnect" })).toBeNull();
});

it("the channel's connection: the server's word, else the connections, and nothing it can't know", () => {
  const conns = (status?: string) => ({ list: (status ? [{ provider: "LINKEDIN", status, displayName: "Oak" }] : []) as Connection[], names: new Map([["LINKEDIN", "LinkedIn"]]) });
  const said = (props: object) => {
    const { container } = render(<ChannelConnection filter="LINKEDIN_POST" conns={conns()} {...props} />);
    const text = container.textContent;
    cleanup();
    return text;
  };
  expect(said({})).toBe("Manual publishing");
  expect(said({ conns: conns("ACTIVE") })).toBe("ConnectedOak");
  expect(said({ conns: conns("ERROR") })).toBe("Needs reconnect");
  expect(said({ conns: "hidden", byHand: true })).toBe("Manual publishing");
  expect(said({ conns: "hidden" })).toBe("");
  expect(said({ filter: "X_POST", conns: "hidden" })).toBe("Manual publishing");
});

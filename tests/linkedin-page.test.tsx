// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const data = (provider: string | null, accounts: { id: string; displayName: string }[]) => {
  m.data = {
    latestVersion: 1, approvalValid: true, approveRefusal: null, approvalBlockers: null, date: { timeZone: "UTC" },
    requirements: { provider, needsImage: false, minImages: 0, maxImages: 10, needsVideo: false, needsBoard: false },
    accounts, decisions: [], attempts: [], productIssues: [], campaign: null,
  };
};
const show = (provider: string | null, accounts: { id: string; displayName: string }[], perms = ["publish.execute", "content.download"]) => {
  data(provider, accounts);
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
  // The post names no Page and there are several: none is chosen for the person.
  expect(screen.getAllByRole("radio").filter((r) => PAGES.some((p) => r.closest("label")?.textContent?.includes(p.displayName)) && (r as HTMLInputElement).checked)).toEqual([]);
  expect(screen.getByText("Choose the account to post from.")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Oak Outlet" }));
  fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
  fireEvent.click(screen.getByRole("button", { name: /Oak Outlet/ }));
  await waitFor(() => expect(m.request).toHaveBeenCalled());
  expect(JSON.parse(m.request.mock.calls[0]![1].body)).toMatchObject({ action: "publish", connectionId: "b" });
});

const WARNED = /login ends on 20 December/;
const at = (status: string, runAt = "2026-12-24T09:00:00.000Z") => ({ id: "at1", status, provider: "LINKEDIN", account: "Oak", runAt, publishedAt: null, externalUrl: null, error: null, by: "Ana" });
const panel = (status: string, id = "p1") => <ReleasePanel base="/b" id={id} channel="LINKEDIN_POST" status={status} version={1} packageHash="h" qualityBlocked={false} perms={["publish.execute"]} onChanged={onChanged} />;
const booking = (...attempts: object[]) => void (m.data = { ...(m.data as object), attempts });
/** Books the post; the server warns that the login ends first (or doesn't). */
const book = async (warns = true) => {
  booking();
  const view = render(panel("APPROVED"));
  m.answer = { attempts: [at("SCHEDULED")], ...(warns && { warnings: [{ code: "loginEnds", message: "Oak's login ends on 20 December, before this post goes out." }] }) };
  fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Confirm/ })));
  booking(at("SCHEDULED"));
  view.rerender(panel("SCHEDULED"));
  return view;
};

it("keeps what the server warned about the booking on screen, on that post only", async () => {
  data("LINKEDIN", PAGES.slice(0, 1));
  const { rerender } = await book();
  expect(screen.getByText(WARNED).getAttribute("role")).toBe("status");
  rerender(panel("SCHEDULED", "p2"));
  expect(screen.queryByText(WARNED)).toBeNull();
});

it.each([["moved", at("SCHEDULED", "2026-12-19T09:00:00.000Z")], ["sent", at("PUBLISHED")], ["cancelled by someone else", at("CANCELLED")]])("drops the warning once the booking is %s", async (_, attempt) => {
  data("LINKEDIN", PAGES.slice(0, 1));
  const { rerender } = await book();
  booking(attempt);
  rerender(panel("SCHEDULED"));
  expect(screen.queryByText(WARNED)).toBeNull();
});

it("drops the warning at the next action, also when the same time is booked again without one", async () => {
  data("LINKEDIN", PAGES.slice(0, 1));
  const { rerender } = await book();
  m.answer = { attempts: [at("SCHEDULED")] };
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
  rerender(panel("SCHEDULED"));
  expect(m.request).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(WARNED)).toBeNull();
});

it("a post whose own Page is broken or gone starts on no other: the person picks, also when one is left", () => {
  data("LINKEDIN", PAGES.slice(0, 1));
  m.data = { ...(m.data as object), plannedConnectionId: "b" };
  render(panel("APPROVED"));
  const publish = () => screen.getByRole("button", { name: "Publish now" }) as HTMLButtonElement;
  expect(publish().disabled).toBe(true);
  expect(screen.getByText(/needs reconnecting or was disconnected\. Choose the Page/)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Oak" }));
  expect(publish().disabled).toBe(false);
});

it("a Page connected, or gone, while the panel is open: never a post to nobody or to another Page", () => {
  data("LINKEDIN", []);
  const { rerender } = render(panel("APPROVED"));
  data("LINKEDIN", PAGES.slice(0, 1));
  rerender(panel("APPROVED"));
  fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
  expect(screen.getByRole("button", { name: "Confirm: post to Oak now" })).toBeTruthy();
  data("LINKEDIN", PAGES.slice(1));
  rerender(panel("APPROVED"));
  expect((screen.getByRole("button", { name: /Confirm|Publish now/ }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText(/undefined/)).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Oak Outlet" }));
  expect((screen.getByRole("button", { name: "Publish now" }) as HTMLButtonElement).disabled).toBe(false);
});

it("a dated post whose only Page is broken says to reconnect, not to schedule it below", () => {
  data("LINKEDIN", []);
  m.data = { ...(m.data as object), scheduledFor: new Date(Date.now() + 5 * 86_400_000).toISOString(), readiness: { ready: false, blockers: [{ code: "connect", message: "Reconnect the LinkedIn account to publish this post.", action: "connect" }] } };
  render(panel("APPROVED"));
  expect(screen.getByTestId("planned-not-booked").textContent).toMatch(/not booked yet: the LinkedIn account needs reconnecting before it can be scheduled\.$/);
  expect(screen.queryByText(/schedule it below/)).toBeNull();
});

it("a Page that needs reconnecting says so, not that LinkedIn is by hand", () => {
  show("LINKEDIN", [], ["publish.execute", "integrations.manage"]);
  expect(screen.getByText(/The LinkedIn account needs reconnecting before this can publish/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Connections" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Reconnect" })).toBeNull();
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
  expect(said({ filter: "X_POST", conns: "hidden" })).toBe("");
  expect(said({ filter: "X_POST" })).toBe("Manual publishing");
});

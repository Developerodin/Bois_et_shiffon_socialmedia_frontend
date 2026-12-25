// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The publish form: which account it starts on, a pin's boards that couldn't be read, and unsaved shorter X texts. */
const m = vi.hoisted(() => ({ data: null as unknown, reload: vi.fn<() => Promise<void>>(), request: vi.fn() }));
vi.mock("@/components/workspace/use-job", async (original) => ({ ...(await original<object>()), useJob: () => ({ data: m.data, failed: false, slow: false, reload: m.reload }) }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandTimes: () => ({ zone: "UTC", zones: { brand: "UTC", viewer: "UTC" }, viewer: "UTC", fmt: () => "" }) }));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: m.request }));

import { publishBlockers, type PreviewResponse } from "@/components/workspace/post-preview/types";
import { ReleasePanel } from "@/components/workspace/release-panel";

const body = { hook: "", caption: "Oak.", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" };
const A = { id: "a", displayName: "Oak" };
const B = { id: "b", displayName: "Elm" };
const release = (provider: string, over: object = {}) => ({
  latestVersion: 2, approvalValid: true, approveRefusal: null, approvalBlockers: null, date: { timeZone: "UTC" },
  requirements: { provider, needsImage: false, minImages: 0, maxImages: 4, needsVideo: false, needsBoard: provider === "PINTEREST" },
  accounts: [A, B], decisions: [], attempts: [], productIssues: [], campaign: null, posted: { text: "Oak." }, ...over,
});
const panel = (channel: string, version = 2, id = "p1") => <ReleasePanel base="/b" id={id} channel={channel} status="APPROVED" version={version} packageHash="h" qualityBlocked={false} perms={["publish.execute", "content.create"]} draftBody={body} onChanged={() => {}} />;
const checked = () => (screen.getAllByRole("radio") as HTMLInputElement[]).filter((r) => r.name === "account" && r.checked).map((r) => r.value);
const publish = () => screen.getByRole("button", { name: "Publish now" }) as HTMLButtonElement;

beforeEach(() => {
  m.reload.mockResolvedValue(undefined);
  m.request.mockResolvedValue({ attempts: [] });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("a post planned for an account that is broken or gone", () => {
  it.each(["INSTAGRAM", "META", "THREADS", "YOUTUBE"])("%s: waits for a choice, never another account in its place", (provider) => {
    m.data = release(provider, { plannedConnectionId: "gone" });
    render(panel("THREADS_POST"));
    expect(checked()).toEqual([]);
    expect(publish().disabled).toBe(true);
    expect(document.getElementById("publish-why")!.textContent).toBe("The account this post was planned for needs reconnecting or was disconnected. Choose the account to post from.");
    fireEvent.click(screen.getByRole("radio", { name: "Elm" }));
    expect(publish().disabled).toBe(false);
  });

  it("asks also when one account is left; one that plans none still starts on the first", () => {
    m.data = release("THREADS", { plannedConnectionId: "gone", accounts: [A] });
    render(panel("THREADS_POST"));
    expect([checked(), publish().disabled]).toEqual([[], true]);
    cleanup();
    m.data = release("THREADS");
    render(panel("THREADS_POST"));
    expect(checked()).toEqual(["a"]);
  });

  it("a pin follows its board to another account, in the form and the preview", () => {
    const boards = { a: [{ id: "1", name: "Indoor" }], b: [{ id: "2", name: "Outdoor" }] };
    m.data = release("PINTEREST", { plannedConnectionId: "gone", plannedBoard: { id: "2", name: "Outdoor" }, boards });
    render(panel("PINTEREST_PIN"));
    expect(checked()).toEqual(["b"]);
    expect(publish().disabled).toBe(false);
    const blockers = (channel: string, plannedBoardName: string | null, said: object[] = []) =>
      publishBlockers({ item: { channel, status: "APPROVED", connectionId: "gone", plannedBoardName }, accounts: [A, B], byHand: false, attempts: [] } as unknown as PreviewResponse, { readiness: { ready: !said.length, blockers: said } } as never).length;
    expect([blockers("PINTEREST_PIN", "Outdoor"), blockers("PINTEREST_PIN", null), blockers("THREADS_POST", null), blockers("THREADS_POST", null, [{ code: "account", message: "Said." }])]).toEqual([0, 1, 1, 1]);
  });
});

describe("a post booked before", () => {
  const was = (connectionId?: string, provider = "INSTAGRAM") => ({ attempts: [{ id: "t2", status: "CANCELLED", provider, account: "Elm", runAt: "2027-01-03T09:00:00.000Z", publishedAt: null, externalUrl: null, error: null, by: "Pam", ...(connectionId ? { connectionId } : {}) }] });
  const starts = (channel: string, provider: string, over: object) => {
    m.data = release(provider, over);
    render(panel(channel));
    const at = checked();
    cleanup();
    return at;
  };
  it("starts on the account of its last booking, also when it was planned for another", () => {
    expect(starts("INSTAGRAM_POST", "INSTAGRAM", was("b"))).toEqual(["b"]);
    expect(starts("INSTAGRAM_POST", "INSTAGRAM", { ...was("b"), plannedConnectionId: "a" })).toEqual(["b"]);
    expect(starts("LINKEDIN_POST", "LINKEDIN", was("b", "LINKEDIN"))).toEqual(["b"]);
  });
  it.each([["the only one left", [A]], ["several", [A, B]]])("that account can't be used any more: the person chooses, and reads why (%s)", (_, accounts) => {
    m.data = release("INSTAGRAM", { ...was("gone"), accounts, plannedConnectionId: "a" });
    render(panel("INSTAGRAM_POST"));
    expect([checked(), publish().disabled]).toEqual([[], true]);
    expect(document.getElementById("publish-why")!.textContent).toBe("The account this post was last booked on needs reconnecting or was disconnected. Choose the account to post from.");
    fireEvent.click(screen.getByRole("radio", { name: "Oak" }));
    expect(checked()).toEqual(["a"]);
  });
  it.each([["another account lists its board", "1"], ["none does", "9"]])("a pin too, whether %s", (_, board) => {
    m.data = release("PINTEREST", { ...was("gone", "PINTEREST"), plannedBoard: { id: board, name: "Indoor" }, boards: { a: [{ id: "1", name: "Indoor" }], b: [] } });
    render(panel("PINTEREST_PIN"));
    expect([checked(), publish().disabled]).toEqual([[], true]);
    expect(document.getElementById("publish-why")!.textContent).toBe("The account this post was last booked on needs reconnecting or was disconnected. Choose the account to post from.");
  });
  it("a pin whose planned board both accounts list starts on it too, with that board", () => {
    const indoor = [{ id: "1", name: "Indoor" }];
    expect(starts("PINTEREST_PIN", "PINTEREST", { ...was("b", "PINTEREST"), plannedBoard: indoor[0], boards: { a: indoor, b: indoor } })).toEqual(["b"]);
  });
  it("as without a booking when that account isn't known or was on another network, for a copy, and for a pin with a planned board", () => {
    expect(starts("INSTAGRAM_POST", "INSTAGRAM", was())).toEqual(["a"]);
    expect(starts("THREADS_POST", "THREADS", was("gone"))).toEqual(["a"]);
    expect(starts("INSTAGRAM_POST", "INSTAGRAM", { ...was("b"), plannedConnectionId: "a", copyFor: { account: "Oak", draftOnly: false, ready: true } })).toEqual(["a"]);
    expect(starts("PINTEREST_PIN", "PINTEREST", { ...was("b", "PINTEREST"), plannedBoard: { id: "1", name: "Indoor" }, boards: { a: [{ id: "1", name: "Indoor" }], b: [] } })).toEqual(["a"]);
  });
});

describe("a pin's boards that couldn't be read", () => {
  it("Load again reads them, and the keyboard goes on at the board", async () => {
    m.data = release("PINTEREST", { accounts: [A], boards: { a: null } });
    const view = render(panel("PINTEREST_PIN"));
    const again = screen.getByRole("button", { name: "Load again" });
    again.focus();
    await act(async () => fireEvent.click(again));
    expect(m.reload).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(again); // failed again: it stays
    m.reload.mockImplementation(async () => {
      m.data = release("PINTEREST", { accounts: [A], boards: { a: [{ id: "1", name: "Indoor" }] } });
      view.rerender(panel("PINTEREST_PIN"));
    });
    await act(async () => fireEvent.click(again));
    expect(screen.queryByRole("button", { name: "Load again" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("Board"));
  });

  it("names the account that couldn't be read when the planned board wasn't found on the others", () => {
    m.data = release("PINTEREST", { plannedBoard: { id: "2", name: "Outdoor" }, boards: { a: [{ id: "1", name: "Indoor" }], b: null } });
    render(panel("PINTEREST_PIN"));
    expect(checked()).toEqual([]);
    expect(screen.getByText("Couldn’t load the boards of Elm.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Load again" })).toBeTruthy();
  });
});

it("an unsaved shorter X text is never replaced by one typed for a newer draft or another post", async () => {
  const x = { premium: false, needsPremium: true, madeWithAi: null, spend: null, paused: false };
  const at = (version: number) => void (m.data = release("X", { accounts: [A], latestVersion: version, posted: { text: "long ".repeat(80) }, x }));
  const type = (value: string) => fireEvent.change(screen.getByLabelText("Shorter text"), { target: { value } });
  at(2);
  const view = render(panel("X_POST"));
  type("First.");
  at(3); // someone saved a newer draft
  view.rerender(panel("X_POST", 3));
  const kept = () => (screen.queryAllByLabelText("Your shorter text, not saved") as HTMLTextAreaElement[]).map((t) => t.value);
  expect(kept()).toEqual(["First."]);
  type("Second.");
  expect(kept()).toEqual(["First."]);
  view.rerender(panel("X_POST", 3, "p2"));
  expect(kept()).toEqual([]);
  type("Other post.");
  view.rerender(panel("X_POST", 3));
  expect([kept(), (screen.getByLabelText("Shorter text") as HTMLTextAreaElement).value]).toEqual([["First."], "Second."]);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save as draft v4" })));
  expect(kept()).toEqual(["First."]);
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  expect(kept()).toEqual([]);
});

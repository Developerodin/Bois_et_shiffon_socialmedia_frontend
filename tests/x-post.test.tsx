// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** An X post in the approval and publishing panel: through the account, the Premium stop, the month's cost, the AI label and the unsure answer. */
const m = vi.hoisted(() => ({ data: null as unknown, request: vi.fn() }));
vi.mock("@/components/workspace/use-job", async (original) => ({ ...(await original<object>()), useJob: () => ({ data: m.data, failed: false, slow: false, reload: async () => {} }) }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandTimes: () => ({ zone: "UTC", zones: { brand: "UTC", viewer: "UTC" }, viewer: "UTC", fmt: () => "" }) }));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: m.request }));

import { ApiError } from "@/components/settings/api";
import { approvalSummary } from "@/components/workspace/post-date-field";
import { previewAccount } from "@/components/workspace/post-preview/post-canvas";
import { publishBlockers, type PreviewResponse } from "@/components/workspace/post-preview/types";
import { ReleasePanel } from "@/components/workspace/release-panel";
import { X_NEEDS_PREMIUM, X_PAUSED, X_PREMIUM_RECONNECT, type XPostView } from "@/shared";

const LONG = "Oak. ".repeat(80).trim();
const month = new Date().toISOString().slice(0, 7);
const X: XPostView = { premium: false, needsPremium: false, madeWithAi: null, spend: null, paused: false };
const body = { hook: "h", caption: LONG, hashtags: ["#oak"], slides: [], script: [], pinTitle: "", altText: "" };
const show = (x: Partial<XPostView> | undefined, over: object = {}, { perms = ["publish.execute", "content.download", "content.create"], status = "APPROVED" } = {}) => {
  m.data = {
    latestVersion: 2, approvalValid: true, approveRefusal: null, approvalBlockers: null, date: { timeZone: "UTC" },
    requirements: { provider: "X", needsImage: false, minImages: 0, maxImages: 4, needsVideo: false, needsBoard: false },
    accounts: [{ id: "a", displayName: "@oak" }], decisions: [], attempts: [], productIssues: [], campaign: null,
    posted: { text: `${LONG}\n\n#oak` }, ...(x && { x: { ...X, ...x } }), ...over,
  };
  return render(<ReleasePanel base="/b" id="p1" channel="X_POST" status={status} version={2} packageHash="h" qualityBlocked={false} perms={perms} draftBody={body} onChanged={() => {}} />);
};
const sent = (n = 0) => JSON.parse(m.request.mock.calls[n]![1].body);
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => m.request.mockResolvedValue({ attempts: [] }));
afterEach(() => {
  cleanup();
  m.request.mockReset();
});

describe("publishing", () => {
  it("goes out through the account, and by hand beside it", async () => {
    show({});
    expect(screen.getByText("@oak")).toBeTruthy();
    expect(button(/Copy/)).toBeTruthy();
    fireEvent.click(button("Publish now"));
    await act(async () => fireEvent.click(button("Confirm: post to @oak now")));
    expect(sent()).toMatchObject({ action: "publish", connectionId: "a" });
  });

  it("by hand while none is connected; an account that needs reconnecting says so", () => {
    show({ premium: null }, { requirements: { provider: null, needsImage: false, minImages: 0, maxImages: 4, needsVideo: false, needsBoard: false }, accounts: [] });
    expect(screen.getByText(/This format is posted by hand/)).toBeTruthy();
    cleanup();
    show({}, { accounts: [] }, { perms: ["publish.execute", "integrations.manage"] });
    expect(screen.getByText(/The X account needs reconnecting before this can publish/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Connections" })).toBeTruthy();
  });

  it("a post planned for an account that is gone waits for a choice, in the form and the preview", () => {
    show({}, { plannedConnectionId: "gone" });
    expect(button("Publish now").disabled).toBe(true);
    expect(screen.getByText(/^The account this post was planned for .* Choose the account to post from\.$/)).toBeTruthy();
    const d = { item: { channel: "X_POST", status: "APPROVED", connectionId: "gone" }, accounts: [{ id: "a", displayName: "@oak" }], byHand: false, attempts: [] } as unknown as PreviewResponse;
    expect(previewAccount(d)).toBeNull();
    expect(publishBlockers(d, { readiness: { ready: true, blockers: [] } } as never).map((b) => b.code)).toEqual(["connect"]);
    expect(previewAccount({ ...d, item: { ...d.item, connectionId: null } })?.displayName).toBe("@oak");
  });

  it("the approver hears that someone still chooses the account", () => {
    expect(approvalSummary(2, { requirements: { provider: "X" }, goesOut: { channel: "X", account: null } })).toMatch(/Someone still has to choose the account and schedule it\.$/);
  });
});

describe("over 280 without Premium", () => {
  it("stops publishing with the server's words; the shortened text is saved whole as a new draft", async () => {
    show({ needsPremium: true });
    expect(button("Publish now").disabled).toBe(true);
    expect(document.getElementById("publish-why")!.textContent).toBe(X_NEEDS_PREMIUM);
    expect(screen.getByText(X_PREMIUM_RECONNECT, { exact: false })).toBeTruthy();
    expect(screen.getByText(/Saving makes draft v3: it needs approval again/)).toBeTruthy();
    expect(button("Save as draft v3").disabled).toBe(true);
    m.request.mockResolvedValueOnce({ text: "Oak, short. #oak", length: 16, max: 280 });
    await act(async () => fireEvent.click(button("Shorten to 280")));
    expect(m.request.mock.calls[0]![0]).toBe("/b/content/shorten");
    expect(sent()).toEqual({ channel: "X_POST", text: `${LONG}\n\n#oak` });
    expect((screen.getByLabelText("Shorter text") as HTMLTextAreaElement).value).toBe("Oak, short. #oak");
    await act(async () => fireEvent.click(button("Save as draft v3")));
    expect(sent(1)).toEqual({ action: "edit", version: 2, body: { ...body, caption: "Oak, short. #oak", hashtags: [] } });
  });

  it("a failed save is said and the text stays", async () => {
    show({ needsPremium: true });
    fireEvent.change(screen.getByLabelText("Shorter text"), { target: { value: "Oak." } });
    m.request.mockRejectedValueOnce(new ApiError(409, "Someone saved a newer draft.", "draft.changed"));
    await act(async () => fireEvent.click(button("Save as draft v3")));
    expect(screen.getByRole("alert").textContent).toBe("Someone saved a newer draft.");
    expect((screen.getByLabelText("Shorter text") as HTMLTextAreaElement).value).toBe("Oak.");
  });

  it("someone who can't edit sees the stop without Shorten", () => {
    show({ needsPremium: true }, {}, { perms: ["publish.execute"] });
    expect(document.getElementById("publish-why")!.textContent).toBe(X_NEEDS_PREMIUM);
    expect(screen.queryByRole("button", { name: /Shorten/ })).toBeNull();
  });

  it("never stops Approve", () => {
    show({ needsPremium: true }, { approvalValid: false, readiness: { ready: false, blockers: [{ code: "needsPremium", message: X_NEEDS_PREMIUM, action: "shorten" }] } }, { perms: ["content.approve"], status: "AWAITING_APPROVAL" });
    expect(button(/^Approve/).disabled).toBe(false);
  });
});

describe("the month's cost", () => {
  const spend = (over: object = {}) => ({ used: 9, limit: 10, month, thisPost: 0.015, hasLink: false, ...over });
  it("shows only when the server sends it; a link says it uses more", () => {
    show({});
    expect(screen.queryByText(/this month/)).toBeNull();
    cleanup();
    show({ spend: spend() });
    expect(screen.getByText("$9 used of $10 this month.")).toBeTruthy();
    cleanup();
    show({ spend: spend({ used: 9.015, thisPost: 0.2, hasLink: true }) });
    expect(screen.getByText("$9.02 used of $10 this month. Posts with links use more: $0.98 is left.")).toBeTruthy();
  });

  it("what no longer fits is a note with the way by hand, never a stop; the server's words once it refused", () => {
    show({ spend: spend({ used: 9.8, thisPost: 0.2 }) });
    expect(screen.queryByText(/isn’t enough for this post/)).toBeNull(); // it just fits
    cleanup();
    show({ spend: spend({ used: 9.9, thisPost: 0.2 }) });
    expect(screen.getByText(/isn’t enough for this post\. Post it by hand, or schedule it for next month\./)).toBeTruthy();
    expect(button("Publish now").disabled).toBe(false);
    expect(button(/Copy/)).toBeTruthy();
    expect(button(/I posted it/)).toBeTruthy();
    cleanup();
    const error = "Nothing was posted. This month's X allowance is used up. Post it by hand, or schedule it for 1 January or later.";
    show({ spend: spend({ used: 9.9, thisPost: 0.2 }) }, { attempts: [{ id: "t", status: "FAILED", provider: "X", account: "@oak", runAt: new Date().toISOString(), publishedAt: null, externalUrl: null, error, code: "x.monthLimit", by: "Ana" }] });
    expect(screen.getAllByText(error)).toHaveLength(2); // beside the button and in the history
    cleanup();
    show({ spend: spend({ used: 10, month: "2020-01" }) }); // read last month: it says nothing about this one
    expect(screen.queryByText(/isn’t enough|this month/)).toBeNull();
  });

  it("paused on our side is a note; trying is allowed", () => {
    show({ paused: true });
    expect(screen.getByText(X_PAUSED)).toBeTruthy();
    expect(button("Publish now").disabled).toBe(false);
  });
});

describe("Made with AI", () => {
  const label = (over: object = {}) => ({ madeWithAi: { value: true, isDefault: true, canChange: true, ...over } });
  it("ticked as the server says; unticking saves at once beside the draft", async () => {
    show(label());
    const box = screen.getByRole("checkbox", { name: "Made with AI" }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    let done: (answer: object) => void = () => {};
    m.request.mockReturnValueOnce(new Promise((r) => (done = r)));
    fireEvent.click(box);
    expect(box.checked).toBe(false);
    expect(screen.getByText("Saving…")).toBeTruthy();
    fireEvent.click(box);
    await act(async () => done({ attempts: [] }));
    expect(m.request).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual({ action: "madeWithAi", value: false });
    expect(screen.queryByText("Saving…")).toBeNull();
  });

  it("stays one box when the panel draws again", () => {
    const { rerender } = show(label());
    const again = <ReleasePanel base="/b" id="p1" channel="X_POST" status="APPROVED" version={2} packageHash="h" qualityBlocked={false} perms={[]} draftBody={body} onChanged={() => {}} />;
    rerender(again);
    rerender(again);
    expect(screen.getAllByRole("checkbox", { name: "Made with AI" })).toHaveLength(1);
  });

  it("posted by hand, the person hears to tick X's own label, and nothing promises it", () => {
    const byHand = { requirements: { provider: null, needsImage: false, minImages: 0, maxImages: 4, needsVideo: false, needsBoard: false }, accounts: [] };
    show(label(), byHand);
    expect(screen.getByText(/^Posting it by hand\? Tick X’s own “Made with AI” label/)).toBeTruthy();
    expect(screen.queryByText(/X shows this label on the post/)).toBeNull();
    cleanup();
    show(label({ value: false }), byHand);
    expect(screen.queryByText(/Posting it by hand\?/)).toBeNull();
    cleanup();
    show(label()); // with an account it can still be posted by hand
    expect(screen.getByText(/X shows this label on the post/)).toBeTruthy();
    expect(screen.getByText(/^Posting it by hand\?/)).toBeTruthy();
  });

  it("a failed save says why and goes back", async () => {
    show(label());
    m.request.mockRejectedValueOnce(new ApiError(409, "Cancel the schedule first to change this.", "madeWithAi.booked"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Made with AI" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Cancel the schedule first to change this."));
    expect((screen.getByRole("checkbox", { name: "Made with AI" }) as HTMLInputElement).checked).toBe(true);
  });

  it("others read it; booked, those who could change it hear how; without pictures there is none", () => {
    show(label({ canChange: false }), {}, { perms: [], status: "SCHEDULED" });
    expect(screen.queryByRole("checkbox", { name: "Made with AI" })).toBeNull();
    expect(screen.getByText(/label on X/).parentElement!.textContent).toMatch(/ Yes$/);
    expect(screen.queryByText(/Cancel the schedule first/)).toBeNull();
    cleanup();
    show(label({ canChange: false, value: false }), {}, { perms: ["content.approve"], status: "SCHEDULED" });
    expect(screen.getByText(/label on X/).parentElement!.textContent).toMatch(/ No$/);
    expect(screen.getByText("Cancel the schedule first to change this.")).toBeTruthy();
    cleanup();
    show(label({ canChange: false })); // approved, and this person publishes but doesn't approve
    expect(screen.queryByRole("checkbox", { name: "Made with AI" })).toBeNull();
    expect(screen.getByText("Only someone who approves posts can change this now.")).toBeTruthy();
    cleanup();
    show({});
    expect(screen.queryByText(/Made with AI/)).toBeNull();
    cleanup();
    show(undefined);
    expect(screen.queryByText(/Made with AI/)).toBeNull();
  });
});

it("an unsure answer says to check the account, and offers no way to send it again", () => {
  const error = "We couldn't confirm whether it posted (timeout). Check the account before trying again.";
  show({}, { attempts: [{ id: "t", status: "PENDING_VERIFY", provider: "X", account: "@oak", runAt: new Date().toISOString(), publishedAt: null, externalUrl: null, error, code: null, by: "Ana" }] }, { status: "PENDING_VERIFY" });
  expect(screen.getByText(error)).toBeTruthy();
  expect(screen.getByRole("button", { name: /It.s live/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Publish|Try again|Send/ })).toBeNull();
});

it("X's own refusal shows as sent; a lost login links to Connections", () => {
  const attempt = (over: object) => ({ id: "t", status: "FAILED", provider: "X", account: "@oak", runAt: new Date().toISOString(), publishedAt: null, externalUrl: null, code: null, by: "Ana", ...over });
  show({}, { attempts: [attempt({ error: "Nothing was posted. X says: not allowed" })] });
  expect(screen.getByText("Nothing was posted. X says: not allowed")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Open Connections" })).toBeNull();
  cleanup();
  show({}, { attempts: [attempt({ error: "X's access expired or was withdrawn — reconnect it.", code: "connection.reconnect" })] }, { perms: ["publish.execute", "integrations.manage"] });
  expect(screen.getByRole("link", { name: "Open Connections" })).toBeTruthy();
});

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown, next: undefined as unknown }));
const send = vi.hoisted(() => vi.fn());
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => { if (job.next) job.data = job.next; } }),
}));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: send }));

import { getUnsaved } from "@/components/context/unsaved";
import { ApiError } from "@/components/settings/api";
import { ReleasePanel } from "@/components/workspace/release-panel";

/** Request changes on an approved or scheduled post: offered and worded from the server's sendBack alone. */
const RUN = "2027-01-03T09:00:00.000Z";
const release = (over: object = {}) => ({
  latestVersion: 2, approvalValid: true, approveRefusal: null, date: { timeZone: "UTC", timeZoneSet: true },
  requirements: { provider: "INSTAGRAM", needsImage: true, minImages: 1, maxImages: 10, needsVideo: false, needsBoard: false },
  accounts: [], decisions: [], productIssues: [], campaign: null, alsoOn: [],
  attempts: [{ id: "a1", status: "SCHEDULED", provider: "INSTAGRAM", account: "Oak Studio", runAt: RUN, publishedAt: null, externalUrl: null, error: null, by: "Pam" }],
  sendBack: { from: "scheduled", client: false }, ...over,
});
const approved = (client = false) => release({ attempts: [], sendBack: { from: "approved", client } });
const changed = vi.fn();
const panel = (status: string, perms: string[]) => <ReleasePanel base="/b" id="p1" status={status} version={2} packageHash="h2" qualityBlocked={false} perms={perms} onChanged={changed} />;
const show = (data: object, status: string, perms = ["content.approve"]) => {
  job.data = data;
  return render(panel(status, perms));
};
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name)!);
const type = (text: string) => fireEvent.change(screen.getByLabelText("What should change?"), { target: { value: text } });
const posted = () => send.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === "POST").map((c) => JSON.parse((c[1] as { body: string }).body));
const text = () => document.body.textContent!;

beforeAll(() => vi.stubEnv("TZ", "UTC"));
beforeEach(() => {
  job.next = undefined;
  send.mockReset();
  send.mockResolvedValue({ sentBack: "rewriting" });
});
afterEach(cleanup);

describe("an approved post", () => {
  it("opens the note in place, asks for it, and can be kept", () => {
    show(approved(), "APPROVED");
    press("Request changes");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(text()).toContain("The post goes back to draft and needs approval again.");
    expect(document.activeElement).toBe(screen.getByLabelText("What should change?"));
    press("Send back");
    expect(screen.getByRole("alert").textContent).toBe("Write what needs to change, so the team knows what to fix.");
    expect(posted()).toEqual([]);
    type("I");
    expect(screen.queryByRole("alert")).toBeNull();
    press("Keep it approved");
    expect(document.activeElement).toBe(button("Request changes"));
  });

  it("sends the draft shown with the note, then says what happens until the new draft is there", async () => {
    job.next = release({ attempts: [], sendBack: null, approvalValid: false });
    const { rerender } = show(approved(), "APPROVED");
    press("Request changes");
    type("It seats eight");
    press("Send back");
    await waitFor(() => expect(screen.getByText("Sent back. It won’t go out. The AI is writing a new version.")).toBeTruthy());
    expect(posted()).toEqual([{ action: "decide", verdict: "CHANGES_REQUESTED", note: "It seats eight", version: 2, packageHash: "h2" }]);
    expect(changed).toHaveBeenCalled();
    expect(document.activeElement?.id).toBe("release-h");
    expect(button("Request changes")).toBeNull();
    job.data = release({ attempts: [], sendBack: null, approvalValid: false, latestVersion: 3 });
    rerender(panel("DRAFT_REVIEW", ["content.approve"]));
    expect(text()).not.toContain("Sent back.");
  });

  it.each([
    ["limit", "Sent back. It won’t go out. The limit for automatic rewrites is used up, so edit it yourself."],
    ["edit", "Sent back. It won’t go out. Edit it to send it for approval again."],
    ["told", "Sent back. It won’t go out. The team has been told."],
  ])("afterwards, %s", async (sentBack, words) => {
    send.mockResolvedValue({ sentBack });
    job.next = release({ attempts: [], sendBack: null, approvalValid: false });
    show(approved(), "APPROVED", ["content.approve", "content.create"]);
    press("Request changes");
    type("x");
    press("Send back");
    await waitFor(() => expect(screen.getByText(words)).toBeTruthy());
  });

  it.each([
    ["limit", "Sent back. It won’t go out. The limit for automatic rewrites is used up, so the team has to edit it."],
    ["edit", "Sent back. It won’t go out. The team has to edit it, then it needs approval again."],
  ])("afterwards, %s, for somebody who can't edit posts", async (sentBack, words) => {
    send.mockResolvedValue({ sentBack });
    job.next = release({ attempts: [], sendBack: null, approvalValid: false });
    show(approved(), "APPROVED");
    press("Request changes");
    type("x");
    press("Send back");
    await waitFor(() => expect(screen.getByText(words)).toBeTruthy());
  });

  it("scheduled by somebody meanwhile: the window asks, the note kept", async () => {
    send.mockRejectedValueOnce(new ApiError(409, "This post isn't waiting for approval", "approval.scheduled"));
    job.next = release();
    const { rerender } = show(approved(), "APPROVED");
    press("Request changes");
    type("It seats eight");
    await act(async () => press("Send back"));
    rerender(panel("SCHEDULED", ["content.approve"]));
    const dialog = await screen.findByRole("dialog", { name: "Take this post off the schedule?" });
    expect((within(dialog).getByLabelText("What should change?") as HTMLTextAreaElement).value).toBe("It seats eight");
    await act(async () => press("Send back"));
    expect(posted()[1]).toMatchObject({ cancelSchedule: true, note: "It seats eight" });
  });
});

describe("a scheduled post", () => {
  it("asks first: when and where it won't go out, the copies that stay", async () => {
    show(release({ alsoOn: [{ id: "f", channel: "FACEBOOK_POST", status: "SCHEDULED", scheduledFor: null }, { id: "l", channel: "LINKEDIN_POST", status: "APPROVED", scheduledFor: null }] }), "SCHEDULED");
    press("Request changes");
    const dialog = screen.getByRole("dialog", { name: "Take this post off the schedule?" });
    expect(dialog.textContent).toMatch(/It won’t go out on (3 January|January 3) at 09:00.* on Instagram \(Oak Studio\)\. After the changes it needs approval again, and someone has to schedule it\./);
    expect(dialog.textContent).toContain("The copies on Facebook and LinkedIn stay as they are.");
    expect(dialog.textContent).not.toContain("The team will read your note");
    press("Keep it scheduled");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(button("Request changes")));
    press("Request changes");
    type("It seats eight");
    press("Send back");
    await waitFor(() => expect(document.activeElement?.id).toBe("release-h"));
    await waitFor(() => expect(posted()).toEqual([{ action: "decide", verdict: "CHANGES_REQUESTED", note: "It seats eight", cancelSchedule: true, version: 2, packageHash: "h2" }]));
  });

  it("sent: the button goes with the window", async () => {
    job.next = release({ attempts: [], sendBack: null, approvalValid: false });
    show(release(), "SCHEDULED");
    press("Request changes");
    type("It seats eight");
    press("Send back");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(/^Sent back\./)).toBeTruthy();
    expect(button("Request changes")).toBeNull();
  });

  it("one copy, and a client's line", () => {
    show(release({ alsoOn: [{ id: "f", channel: "FACEBOOK_POST", status: "SCHEDULED", scheduledFor: null }], sendBack: { from: "scheduled", client: true } }), "SCHEDULED");
    press("Request changes");
    expect(text()).toContain("The copy on Facebook stays as it is.");
    expect(text()).toContain("The team will read your note and take it from there.");
  });

  it("refused: the reason stays on screen with the note, also when it is going out by now", async () => {
    send.mockRejectedValueOnce(new ApiError(409, "It's already going out, so it can't be sent back."));
    job.next = release({ sendBack: null });
    show(release(), "SCHEDULED");
    press("Request changes");
    type("It seats eight");
    press("Send back");
    expect((await screen.findByRole("alert")).textContent).toBe("It's already going out, so it can't be sent back.");
    expect((screen.getByLabelText("What should change?") as HTMLTextAreaElement).value).toBe("It seats eight");
    // The server's reason stays while they type.
    type("It seats eight.");
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it.each([["APPROVED", "Keep it approved"], ["SCHEDULED", "OK"]])("%s, not offered any more while the note is open: the focus goes to the panel's heading", async (status, keep) => {
    const { rerender } = show(status === "APPROVED" ? approved() : release(), status);
    press("Request changes");
    job.data = release({ sendBack: null });
    rerender(panel(status, ["content.approve"]));
    press(keep);
    await waitFor(() => expect(document.activeElement?.id).toBe("release-h"));
  });

  it.each([["approved", "Keep it approved"], ["scheduled", null]])("%s: a typed note is asked about also once it is closed, until it was sent or can't be", async (from, keep) => {
    const status = from.toUpperCase();
    const { rerender } = show(from === "approved" ? approved() : release(), status);
    const guarded = () => getUnsaved().entries.length > 0;
    press("Request changes");
    expect(guarded()).toBe(false);
    type("It seats eight");
    expect(guarded()).toBe(true);
    if (keep) press(keep);
    else fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByLabelText("What should change?")).toBeNull();
    expect(guarded()).toBe(true);
    press("Request changes");
    expect((screen.getByLabelText("What should change?") as HTMLTextAreaElement).value).toBe("It seats eight");
    if (keep) press(keep);
    else fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    job.data = release({ sendBack: null });
    rerender(panel(status, ["content.approve"]));
    expect(guarded()).toBe(false);
  });

  it("on a low screen the text scrolls, not the buttons", () => {
    show(release({ sendBack: { from: "scheduled", client: true } }), "SCHEDULED");
    press("Request changes");
    const scrolls = screen.getByLabelText("What should change?").closest(".overflow-y-auto.min-h-0")!;
    expect(scrolls).not.toBeNull();
    expect(scrolls.textContent).toContain("Take this post off the schedule?");
    expect(scrolls.contains(button("Send back"))).toBe(false);
    expect(scrolls.contains(button("Keep it scheduled"))).toBe(false);
  });

  it("published or sent back by somebody meanwhile: the window says so with the reason, asks nothing, and closing it keeps the focus", async () => {
    send.mockRejectedValueOnce(new ApiError(409, "This post isn't waiting for approval"));
    const { rerender } = show(release(), "SCHEDULED");
    press("Request changes");
    type("It seats eight");
    job.next = release({ sendBack: null });
    press("Send back");
    expect((await screen.findByRole("alert")).textContent).toBe("This post isn't waiting for approval");
    rerender(panel("SCHEDULED", ["content.approve"]));
    expect(screen.getByText("This post can’t be sent back any more")).toBeTruthy();
    expect(text()).not.toContain("Take this post off the schedule?");
    expect(text()).not.toContain("It won’t go out");
    expect(button("Send back")).toBeNull();
    expect((screen.getByLabelText("What should change?") as HTMLTextAreaElement).value).toBe("It seats eight");
    press("OK");
    await waitFor(() => expect(document.activeElement?.id).toBe("release-h"));
  });

  it("with an issue: the button instead of being told to cancel first", () => {
    const issue = { productIssues: [{ productId: "p", kind: "price", message: "The price changed", refuses: true, overridable: false }] };
    show(release(issue), "SCHEDULED", ["content.approve", "publish.execute"]);
    expect(text()).not.toContain("Cancel the schedule, then request changes.");
    expect(button("Request changes")).not.toBeNull();
    cleanup();
    show(release({ ...issue, sendBack: null }), "SCHEDULED", ["content.approve", "publish.execute"]);
    expect(text()).toContain("Cancel the schedule, then request changes.");
  });
});

it("no button without the server's word, and one where an approved post's issue already offers it", () => {
  for (const sendBack of [null, undefined]) {
    show(release({ sendBack }), "SCHEDULED");
    expect(button("Request changes")).toBeNull();
    cleanup();
  }
  show({ ...approved(), productIssues: [{ productId: "p", kind: "availability", message: "Sold out", refuses: true, overridable: true }] }, "APPROVED");
  expect(screen.getAllByRole("button", { name: "Request changes" })).toHaveLength(1);
});

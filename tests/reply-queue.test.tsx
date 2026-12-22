// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Answers by URL (and method); a function answer may throw. Every call is kept. */
const api = vi.hoisted(() => ({ calls: [] as { url: string; method: string; body?: unknown }[], answers: {} as Record<string, unknown> }));
vi.mock("@/components/settings/api", async (orig) => {
  const real = await orig<typeof import("@/components/settings/api")>();
  return {
    ...real,
    request: vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      api.calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const a = api.answers[`${method} ${url}`];
      if (a === undefined) throw new real.ApiError(500, `no answer for ${method} ${url}`);
      return typeof a === "function" ? (a as () => unknown)() : a;
    }),
  };
});
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ zones: { brand: "UTC", viewer: "UTC" } }) }));

import { ReplyQueue, replyActions, replyStatusLine } from "@/components/reviews/reply-queue";
import { ReviewCard } from "@/components/reviews/review-card";
import { ApiError } from "@/components/settings/api";
import type { ReplyRow } from "@/lib/google-business";

const B = "/api/v1/workspaces/w/brands/b";
const Q = `${B}/google/review-replies`;
const zones = { brand: "UTC", viewer: "UTC" };
const row = (id: string, over: Partial<ReplyRow> = {}): ReplyRow => ({
  id, reviewId: `rev-${id}`, rating: 5, language: "fr", draft: `Merci ${id}`, status: "DRAFTED", reason: null, mode: "APPROVAL", attempt: 2,
  dueAt: null, postedAt: null, googleState: null, stuck: false, createdAt: "2026-12-21T10:00:00Z",
  review: { author: `Person ${id}`, rating: 5, comment: `Words of ${id}`, createdAt: "2026-12-20T10:00:00Z", reply: null }, ...over,
});

const queue = (canAct = true) => render(<ReplyQueue w="w" b="b" canAct={canAct} />);
beforeEach(() => {
  api.calls = [];
  api.answers = { [`GET ${Q}?status=queue`]: { replies: [row("a")], liveRead: true } };
});
afterEach(cleanup);

describe("reply actions", () => {
  it("follows the server's allowed moves", () => {
    expect(replyActions(row("a"))).toEqual({ edit: true, approve: true, skip: true });
    expect(replyActions(row("a", { status: "APPROVED" }))).toEqual({ edit: true, approve: false, skip: true });
    expect(replyActions(row("a", { status: "FAILED", reason: "ai", draft: null }))).toEqual({ edit: false, approve: false, skip: true });
    // Rejected by Google: edit first, then approve.
    expect(replyActions(row("a", { status: "FAILED", reason: "rejected:REPETITIVE" }))).toEqual({ edit: true, approve: false, skip: true });
    expect(replyActions(row("a", { status: "FAILED", reason: "busy" }))).toEqual({ edit: true, approve: true, skip: true });
    // Not stuck yet: the app is still finding out.
    expect(replyActions(row("a", { status: "UNKNOWN" }))).toEqual({ edit: false, approve: false, skip: false });
    expect(replyActions(row("a", { status: "POSTING", stuck: true }))).toEqual({ edit: false, approve: true, skip: true });
    expect(replyActions(row("a", { status: "POSTED" }))).toEqual({ edit: false, approve: false, skip: false });
    expect(replyActions(row("a", { status: "SKIPPED", reason: "edited" }))).toEqual({ edit: false, approve: false, skip: false });
  });

  it("says each state in fixed words", () => {
    const now = Date.parse("2026-12-22T10:00:00Z");
    expect(replyStatusLine(row("a", { status: "APPROVED", mode: "AUTO", dueAt: "2026-12-22T11:00:00Z" }), zones, now).text).toMatch(/^Posts automatically at .* unless you skip or edit it\.$/);
    expect(replyStatusLine(row("a", { status: "UNKNOWN", stuck: true }), zones, now).text).toBe("We couldn't confirm this reply. Check it on Google, then post again or skip.");
    expect(replyStatusLine(row("a", { status: "UNKNOWN" }), zones, now).text).toMatch(/^Sent\. Google didn't confirm yet/);
    expect(replyStatusLine(row("a", { status: "FAILED", reason: "rejected:ADVERTISING_AND_SOLICITATION" }), zones, now).text).toBe("Google didn't publish this reply: it reads as an ad or asks for contact. Edit it and post again.");
    expect(replyStatusLine(row("a", { status: "FAILED", reason: "something_new" }), zones, now).tone).toBe("error");
    expect(replyStatusLine(row("a", { status: "SKIPPED", reason: "edited" }), zones, now).text).toMatch(/^The reviewer changed this review/);
    expect(replyStatusLine(row("a", { status: "POSTED", mode: "AUTO", googleState: "PENDING", postedAt: "2026-12-22T09:00:00Z" }), zones, now).text).toMatch(/^Posted automatically on .*\. Waiting for Google/);
  });
});

describe("the reply queue", () => {
  it("shows the review and the draft as plain text", async () => {
    api.answers[`GET ${Q}?status=queue`] = { replies: [row("a", { draft: "<i>merci</i>", review: { author: null, rating: 4, comment: "<b>bold</b>", createdAt: "2026-12-20T10:00:00Z", reply: null } })], liveRead: true };
    const view = queue();
    await view.findByText("<b>bold</b>");
    expect(view.getByText("<i>merci</i>")).toBeTruthy();
    expect(view.container.querySelector("b, i")).toBeNull();
    expect(view.getByText("A Google user")).toBeTruthy();
    expect(view.getByRole("img", { name: "4 out of 5 stars" })).toBeTruthy();
  });

  it("approves with the attempt it saw, then reads the list again", async () => {
    api.answers[`POST ${Q}/a/approve`] = () => undefined;
    const view = queue();
    fireEvent.click(await view.findByRole("button", { name: "Approve and post" }));
    await waitFor(() => expect(api.calls.filter((c) => c.url === `${Q}?status=queue`)).toHaveLength(2));
    expect(api.calls.find((c) => c.method === "POST")).toEqual({ url: `${Q}/a/approve`, method: "POST", body: { attempt: 2 } });
  });

  it("shows a 409 as 'This reply changed. Refresh.' with a Refresh button", async () => {
    api.answers[`POST ${Q}/a/approve`] = () => { throw new ApiError(409, "This reply changed. Refresh."); };
    const view = queue();
    fireEvent.click(await view.findByRole("button", { name: "Approve and post" }));
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toContain("This reply changed. Refresh.");
    fireEvent.click(within(alert).getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(api.calls.filter((c) => c.url === `${Q}?status=queue`)).toHaveLength(2));
  });

  it("shows the 'replies are off' 409 without a Refresh button, which can't help", async () => {
    api.answers[`POST ${Q}/a/approve`] = () => { throw new ApiError(409, "Review replies are off. Turn them on in Reply settings first."); };
    const view = queue();
    fireEvent.click(await view.findByRole("button", { name: "Approve and post" }));
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toContain("Review replies are off. Turn them on in Reply settings first.");
    expect(within(alert).queryByRole("button", { name: "Refresh" })).toBeNull();
  });

  it("edits the draft: saves the trimmed text with the attempt", async () => {
    api.answers[`PATCH ${Q}/a`] = () => undefined;
    const view = queue();
    fireEvent.click(await view.findByRole("button", { name: "Edit" }));
    const save = view.getByRole("button", { name: "Save draft" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true); // nothing changed yet
    fireEvent.change(view.getByLabelText(/Our reply, shown publicly/), { target: { value: "  Merci beaucoup !  " } });
    fireEvent.click(save);
    await waitFor(() => expect(api.calls.find((c) => c.method === "PATCH")).toEqual({ url: `${Q}/a`, method: "PATCH", body: { draft: "Merci beaucoup !", attempt: 2 } }));
  });

  it("skips only after a confirm", async () => {
    api.answers[`POST ${Q}/a/skip`] = () => undefined;
    const view = queue();
    fireEvent.click(await view.findByRole("button", { name: "Skip" }));
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
    fireEvent.click(await view.findByRole("button", { name: "Skip reply" }));
    await waitFor(() => expect(api.calls.find((c) => c.method === "POST")).toEqual({ url: `${Q}/a/skip`, method: "POST", body: { attempt: 2 } }));
  });

  it("offers no actions without publish.execute", async () => {
    const view = queue(false);
    await view.findByText("Merci a");
    expect(view.queryByRole("button", { name: "Approve and post" })).toBeNull();
    expect(view.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(view.queryByRole("button", { name: "Skip" })).toBeNull();
  });

  it("switches to Problems and Sent, each with its empty line", async () => {
    api.answers[`GET ${Q}?status=problems`] = { replies: [row("p", { status: "SKIPPED", reason: "edited", draft: null })], liveRead: true };
    api.answers[`GET ${Q}?status=sent`] = { replies: [], liveRead: true };
    const view = queue();
    await view.findByText("Merci a");
    fireEvent.click(view.getByLabelText("Problems"));
    await view.findByText(/The reviewer changed this review/);
    fireEvent.click(view.getByLabelText("Sent by the app"));
    await view.findByText("The app hasn't posted any replies yet.");
  });

  it("says when Google didn't send the review texts, and when a review isn't shown", async () => {
    api.answers[`GET ${Q}?status=queue`] = { replies: [row("a", { review: null })], liveRead: false };
    const view = queue();
    await view.findByText(/Google didn't answer just now/);
    expect(view.getByText(/The review's words aren't shown/)).toBeTruthy();
    expect(view.getByText("Merci a")).toBeTruthy();
  });

  it("shows the empty queue, a load error with retry, and a 403", async () => {
    api.answers[`GET ${Q}?status=queue`] = { replies: [], liveRead: true };
    let view = queue();
    await view.findByText(/No replies are waiting/);
    cleanup();
    api.answers[`GET ${Q}?status=queue`] = () => { throw new ApiError(500, "Server down"); };
    view = queue();
    await view.findByText("Server down");
    expect(view.getByRole("button", { name: /Try again/ })).toBeTruthy();
    cleanup();
    api.answers[`GET ${Q}?status=queue`] = () => { throw new ApiError(403, "Forbidden"); };
    view = queue();
    await view.findByText("You can't see this business's replies.");
  });
});

describe("the reply box when Google doesn't confirm (202)", () => {
  it("keeps the text, says it was sent, and doesn't post it twice", async () => {
    const review = { id: "r1", author: "Ann", rating: 5, comment: "Great", createdAt: "2026-12-20T10:00:00Z", reply: null };
    api.answers[`PUT ${B}/google/reviews/r1/reply`] = { reply: null, pending: true, detail: "Sent." };
    const onReplied = vi.fn();
    const view = render(<ReviewCard w="w" b="b" review={review} zones={zones} canReply canDraft={false} onReplied={onReplied} />);
    fireEvent.click(view.getByRole("button", { name: "Reply" }));
    fireEvent.change(view.getByLabelText(/Your reply, shown publicly/), { target: { value: "Merci" } });
    fireEvent.click(view.getByRole("button", { name: "Post reply" }));
    await view.findByText(/Sent\. Google didn't confirm yet/);
    expect(onReplied).not.toHaveBeenCalled();
    expect((view.getByRole("button", { name: "Post reply" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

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

import { mergeReviews, ReviewsBoard, safeUrl } from "@/components/reviews/reviews-board";
import { replyFits, replyStateLine } from "@/components/reviews/review-card";
import { ApiError } from "@/components/settings/api";
import type { GoogleReview } from "@/lib/google-business";

const B = "/api/v1/workspaces/w/brands/b";
const review = (id: string, over: Partial<GoogleReview> = {}): GoogleReview => ({ id, author: `Person ${id}`, rating: 5, comment: `Words of ${id}`, createdAt: "2026-12-20T10:00:00Z", reply: null, ...over });
const page1 = (over: object = {}) => ({ connected: true, average: 4.6, total: 120, reviewUrl: "https://g.page/r/abc/review", name: "Bois & Chiffons Paris", address: "1 rue de Rivoli, Paris", verified: true, reviews: [review("r1"), review("r2")], nextCursor: "tok 1", ...over });
/** A later page: no totals or profile details. */
const olderPage = (reviews: GoogleReview[], nextCursor: string | null = null) => ({ connected: true, reviews, nextCursor });

const board = (p: Partial<Parameters<typeof ReviewsBoard>[0]> = {}) => render(<ReviewsBoard w="w" b="b" canReply canDraft canManage highlight={null} {...p} />);
beforeEach(() => {
  api.calls = [];
  api.answers = { [`GET ${B}/google/reviews`]: page1() };
});
afterEach(cleanup);
// jsdom has no scrolling.
Element.prototype.scrollIntoView = vi.fn();

describe("reviews helpers", () => {
  it("keeps page 1 first and drops a review the older pages repeat", () => {
    expect(mergeReviews([review("a"), review("b")], [review("b"), review("c"), review("c")]).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
  it("links only to https addresses", () => {
    expect(safeUrl("https://g.page/x")).toBe("https://g.page/x");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("http://g.page/x")).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
  it("words Google's moderation states with fixed texts", () => {
    expect(replyStateLine({ state: "PENDING" })?.text).toMatch(/^Waiting for Google/);
    expect(replyStateLine({ state: "REJECTED", policyViolation: "ADVERTISING_AND_SOLICITATION" })?.text).toBe("Google didn't publish this reply: it reads as an ad or asks for contact. Edit it and post again.");
    expect(replyStateLine({ state: "REJECTED", policyViolation: "SOMETHING_NEW" })?.text).toBe("Google didn't publish this reply. Edit it and post again.");
    expect(replyStateLine({ state: "APPROVED" })).toBeNull();
    expect(replyStateLine({})).toBeNull();
  });
  it("fits a reply within Google's 4,096 bytes", () => {
    expect(replyFits("  ")).toBe(false);
    expect(replyFits("é".repeat(2048))).toBe(true);
    expect(replyFits("é".repeat(2049))).toBe(false);
  });
});

describe("the Reviews page", () => {
  it("shows the profile card, the rating, the reviews as plain text, and the review link", async () => {
    api.answers[`GET ${B}/google/reviews`] = page1({ reviews: [review("r1", { comment: "<b>bold</b>", author: null })] });
    const view = board();
    await view.findByText("<b>bold</b>");
    expect(view.container.querySelector("b")).toBeNull();
    await view.findByText("Bois & Chiffons Paris");
    const t = view.container.textContent ?? "";
    for (const s of ["1 rue de Rivoli, Paris", "4.6 out of 5", "120 reviews on Google", "A Google user"]) expect(t).toContain(s);
    expect(view.getByRole("link", { name: /Link for customers to write a review/ }).getAttribute("href")).toBe("https://g.page/r/abc/review");
    expect(view.getByRole("img", { name: "5 out of 5 stars" })).toBeTruthy();
    // The card comes from page 1: no second read of the profile.
    expect(api.calls.map((c) => c.url)).toEqual([`${B}/google/reviews`]);
  });

  it("keeps page 1's totals after a later page loads", async () => {
    api.answers[`GET ${B}/google/reviews?cursor=tok%201`] = olderPage([review("r3")]);
    const view = board();
    fireEvent.click(await view.findByRole("button", { name: "Load more" }));
    await view.findByText("Words of r3");
    expect(view.container.textContent).toContain("120 reviews on Google");
    expect(view.container.textContent).toContain("4.6 out of 5");
  });

  it("says a review link comes once the profile is verified", async () => {
    api.answers[`GET ${B}/google/reviews`] = page1({ reviewUrl: null, verified: false });
    expect(await board().findByText(/Google gives a review link once the profile is verified/)).toBeTruthy();
  });

  it("says when no profile is connected", async () => {
    api.answers[`GET ${B}/google/reviews`] = { connected: false, reviews: [] };
    expect((await board({ canManage: false }).findByText(/No Google Business Profile is connected/)).textContent).toContain("Ask someone who manages connections");
  });

  it("loads older reviews with the cursor, and keeps them after page 1 is read again", async () => {
    api.answers[`GET ${B}/google/reviews?cursor=tok%201`] = olderPage([review("r2"), review("r3")]);
    const view = board();
    fireEvent.click(await view.findByRole("button", { name: "Load more" }));
    await view.findByText("Words of r3");
    expect(view.getAllByText("Words of r2")).toHaveLength(1);
    expect(view.queryByRole("button", { name: "Load more" })).toBeNull();
    // A focus over a minute later reads page 1 again (now with a newer review) and keeps r3.
    api.answers[`GET ${B}/google/reviews`] = page1({ reviews: [review("r0"), review("r1")] });
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 120_000);
    fireEvent.focus(window);
    await view.findByText("Words of r0");
    expect(view.getByText("Words of r3")).toBeTruthy();
    later.mockRestore();
  });

  it("keeps the list and a reply being written when a focus read fails", async () => {
    const view = board();
    fireEvent.click((await view.findAllByRole("button", { name: "Reply" }))[0]);
    fireEvent.change(view.getByLabelText(/Your reply/), { target: { value: "half written" } });
    api.answers[`GET ${B}/google/reviews`] = () => { throw new ApiError(502, "Google didn't answer."); };
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 120_000);
    fireEvent.focus(window);
    await waitFor(() => expect(api.calls.filter((c) => c.url === `${B}/google/reviews`)).toHaveLength(2));
    later.mockRestore();
    await new Promise((r) => setTimeout(r, 0));
    expect((view.getByLabelText(/Your reply/) as HTMLTextAreaElement).value).toBe("half written");
    expect(view.queryByText("Google didn't answer.")).toBeNull();
  });

  it("keeps a reply posted on an older page after page 1 is read again", async () => {
    api.answers[`GET ${B}/google/reviews?cursor=tok%201`] = olderPage([review("r3")]);
    api.answers[`PUT ${B}/google/reviews/r3/reply`] = { reply: { comment: "Thanks r3", updatedAt: "2026-12-21T10:00:00Z" } };
    const view = board();
    fireEvent.click(await view.findByRole("button", { name: "Load more" }));
    const card = within((await view.findByText("Words of r3")).closest("article")!);
    fireEvent.click(card.getByRole("button", { name: "Reply" }));
    fireEvent.change(card.getByLabelText(/Your reply/), { target: { value: "Thanks r3" } });
    fireEvent.click(card.getByRole("button", { name: "Post reply" }));
    await card.findByText("Thanks r3");
    api.answers[`GET ${B}/google/reviews`] = page1({ reviews: [review("r0"), review("r1")] });
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 120_000);
    fireEvent.focus(window);
    await view.findByText("Words of r0");
    later.mockRestore();
    expect(card.getByText("Thanks r3")).toBeTruthy();
  });

  it("offers a reload when Google no longer takes the page's token", async () => {
    api.answers[`GET ${B}/google/reviews?cursor=tok%201`] = () => { throw new ApiError(409, "The list changed or Google didn't answer. Reload to see the newest reviews."); };
    const view = board();
    fireEvent.click(await view.findByRole("button", { name: "Load more" }));
    await view.findByText(/The list changed/);
    expect(view.queryByRole("button", { name: "Load more" })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(api.calls.filter((c) => c.url === `${B}/google/reviews`)).toHaveLength(2));
  });

  it("shows no Load more without a cursor (the server's sync switch off)", async () => {
    api.answers[`GET ${B}/google/reviews`] = page1({ nextCursor: undefined });
    const view = board();
    await view.findByText("Words of r1");
    expect(view.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("drafts into the box only, then posts the reply and shows it", async () => {
    api.answers[`POST ${B}/customers/draft`] = { draft: "Merci beaucoup !" };
    api.answers[`PUT ${B}/google/reviews/r1/reply`] = { reply: { comment: "Merci beaucoup !", updatedAt: "2026-12-21T10:00:00Z", state: "PENDING" } };
    const view = board();
    const card = within((await view.findByText("Words of r1")).closest("article")!);
    fireEvent.click(card.getByRole("button", { name: "Reply" }));
    fireEvent.click(card.getByRole("button", { name: "Draft with AI" }));
    await waitFor(() => expect((card.getByLabelText(/Your reply/) as HTMLTextAreaElement).value).toBe("Merci beaucoup !"));
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({ kind: "review", text: "Words of r1", rating: 5, author: "Person" });
    expect(api.calls.some((c) => c.method === "PUT")).toBe(false);
    fireEvent.click(card.getByRole("button", { name: "Post reply" }));
    await card.findByText(/^Waiting for Google/);
    expect(api.calls.find((c) => c.method === "PUT")?.body).toEqual({ comment: "Merci beaucoup !" });
  });

  it("asks before replacing a reply already on Google", async () => {
    api.answers[`GET ${B}/google/reviews`] = page1({ reviews: [review("r1", { reply: { comment: "Old", updatedAt: "2026-12-20T11:00:00Z", state: "REJECTED", policyViolation: "REPETITIVE" } })] });
    api.answers[`PUT ${B}/google/reviews/r1/reply`] = { reply: { comment: "New", updatedAt: "2026-12-21T10:00:00Z", state: "PENDING" } };
    const view = board();
    await view.findByText(/Google didn't publish this reply: it reads too much like other replies/);
    fireEvent.click(view.getByRole("button", { name: "Edit reply" }));
    fireEvent.change(view.getByLabelText(/Your reply/), { target: { value: "New" } });
    fireEvent.click(view.getByRole("button", { name: "Post reply" }));
    expect(api.calls.some((c) => c.method === "PUT")).toBe(false);
    fireEvent.click(await view.findByRole("button", { name: "Replace reply" }));
    await view.findByText("New");
    expect(api.calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("shows no reply box without publish.execute, and no draft without content.create", async () => {
    const view = board({ canReply: false });
    await view.findByText("Words of r1");
    expect(view.queryByRole("button", { name: "Reply" })).toBeNull();
    cleanup();
    const other = board({ canDraft: false });
    fireEvent.click((await other.findAllByRole("button", { name: "Reply" }))[0]);
    expect(other.queryByRole("button", { name: "Draft with AI" })).toBeNull();
  });

  it("rings the review a link points at, or says it isn't shown", async () => {
    const view = board({ highlight: "r2" });
    await view.findByText("Words of r2");
    await waitFor(() => expect(document.activeElement?.id).toBe("review-r2"));
    expect(document.getElementById("review-r2")?.className).toContain("ring-2");
    cleanup();
    expect((await board({ highlight: "gone" }).findByText(/isn't in the reviews shown/)).textContent).toContain("Load more to look further back");
  });

  it("never keeps the reply box in browser storage", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    const view = board();
    fireEvent.click((await view.findAllByRole("button", { name: "Reply" }))[0]);
    fireEvent.change(view.getByLabelText(/Your reply/), { target: { value: "secret words" } });
    expect(set.mock.calls.some((c) => String(c[1]).includes("secret words"))).toBe(false);
    set.mockRestore();
  });
});

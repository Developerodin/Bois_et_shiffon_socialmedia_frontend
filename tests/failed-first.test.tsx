// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DecisionsList, morePosts, nextDecisions } from "@/components/workspace/decisions-box";
import { filterFromSearch, filterItems, filterToSearch } from "@/lib/calendar-filter";

afterEach(cleanup);
const now = new Date("2026-12-25T12:00:00Z");
const post = (id: string, status: string, publishIssue: "FAILED" | "CHECK" | null = null, scheduledFor: string | null = null) => ({ id, title: id, status, scheduledFor, publishIssue, latest: null });
const args = (over: Partial<Parameters<typeof nextDecisions>[0]>) => ({ posts: null, tasks: null, ideas: null, perms: ["content.approve"], tasksOn: true, isAside: () => false, now, ...over });

describe("posts that didn't go out", () => {
  const posts = [post("waits", "AWAITING_APPROVAL", null, "2026-12-26T09:00:00Z"), post("failed", "APPROVED", "FAILED", "2026-12-30T09:00:00Z"), post("unsure", "PENDING_VERIFY", "CHECK")];
  it("come first, each once, and say what happened", () => {
    expect(nextDecisions(args({ posts })).map((d) => [d.key, d.why])).toEqual([["post-failed", "Didn't go out"], ["post-unsure", "Check whether it went out"], ["post-waits", "Post waiting for approval"]]);
  });
  it("stay away with the blocked posts a person set aside", () => {
    expect(nextDecisions(args({ posts, isAside: (id) => id === "need-blocked" })).map((d) => d.key)).toEqual(["post-waits"]);
  });
});

describe("and N more", () => {
  const waiting = (n: number) => Array.from({ length: n }, (_, i) => post(`p${i}`, "AWAITING_APPROVAL"));
  it("counts the posts not shown, never tasks or ideas", () => {
    expect(morePosts(args({ posts: waiting(7) }))).toBe(4);
    expect(morePosts(args({ posts: waiting(3) }))).toBe(0);
    expect(morePosts(args({ posts: waiting(2), tasks: [{ id: "t", title: "T" }, { id: "u", title: "U" }] }))).toBe(0);
    expect(morePosts(args({ posts: [...waiting(1), post("b", "BLOCKED")], tasks: [{ id: "t", title: "T" }, { id: "u", title: "U" }] }))).toBe(1);
  });
  it("links to the calendar, only when there are more", () => {
    const show = (more: number) => render(<DecisionsList decisions={nextDecisions(args({ posts: waiting(3) }))} more={more} onOpen={() => {}} onShowPanel={() => {}} />);
    show(4);
    expect(screen.getByRole("link", { name: "and 4 more posts" }).getAttribute("href")).toBe("/calendar");
    cleanup();
    show(1);
    expect(screen.getByRole("link", { name: "and 1 more post" })).toBeTruthy();
    cleanup();
    show(0);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

it("the calendar's filter finds rejected posts, to and from the address", () => {
  const filter = filterFromSearch(new URLSearchParams("cf_status=rejected"));
  expect(filter).toEqual({ status: "rejected" });
  expect(filterToSearch(filter)).toBe("cf_status=rejected");
  const items = [post("no", "REJECTED"), post("waits", "AWAITING_APPROVAL")].map((p) => ({ ...p, channel: "INSTAGRAM_POST", owner: null, campaignId: null }));
  expect(filterItems(items as never[], filter, null, now)).toMatchObject([{ id: "no" }]);
});

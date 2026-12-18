// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ request: vi.fn(), search: "", plan: undefined as undefined | ((id: string) => void) }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/calendar",
  useSearchParams: () => new URLSearchParams(m.search),
}));
vi.mock("@/components/agents/drawer/plan-post-dialog", async (orig) => ({ ...(await orig<object>()), usePlanPost: () => ({ plan: m.plan, dialog: null }) }));

import { TrackIdeaLink } from "@/components/calendar/track-idea-link";
import { TrackView } from "@/components/calendar/track-view";
import { FeaturesProvider } from "@/components/shell/features";
import { offeredView, parseCalendarView } from "@/components/calendar/calendar-skeletons";
import { stepsText, trackFromSearch, trackHref, trackUrl, withDay, withTrack } from "@/lib/idea-track";
import type { TrackIdea, TrackPage, TrackPost } from "@/shared";

const post = (id: string, over: Partial<TrackPost> = {}): TrackPost => ({ id, title: `Post ${id}`, channel: "INSTAGRAM_POST", status: "AWAITING_APPROVAL", step: "awaiting", scheduledFor: "2026-12-20T09:00:00.000Z", byHand: false, account: "@oak", brief: null, studio: false, workflowId: null, publishIssue: null, latest: null, ...over }) as TrackPost;
const idea = (id: string, posts: TrackPost[], over: Partial<TrackIdea> = {}): TrackIdea => {
  const steps: TrackIdea["steps"] = {};
  for (const p of posts) steps[p.step] = (steps[p.step] ?? 0) + 1;
  return { id, title: `Idea ${id}`, status: posts.length ? "PLANNED" : "NEW", inWorkflow: false, snoozedUntil: null, validUntil: null, postCount: posts.length, steps, nextAt: posts[0]?.scheduledFor ?? null, posts, ...over } as TrackIdea;
};
const answer = (over: Partial<TrackPage> = {}): TrackPage => ({ ideas: [], total: over.ideas?.length ?? 0, page: 1, rest: null, ...over });

let base = 0;
const onOpen = vi.fn();
const onOpenIdeas = vi.fn();
const view = (over: object = {}) => <TrackView base={`/b${base}`} perms={["content.create"]} zones={{ brand: "UTC", viewer: "UTC" }} selectedId={null} onOpen={onOpen} onOpenIdeas={onOpenIdeas} notice={null} strip={null} {...over} />;
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));
const show = async (page: TrackPage | Error, search = "") => {
  m.search = search;
  window.history.replaceState(null, "", `/calendar${search ? `?${search}` : ""}`);
  m.request.mockImplementation(async () => { if (page instanceof Error) throw page; return page; });
  const r = render(view());
  await settle();
  return r;
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  base++;
  m.plan = undefined;
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  onOpen.mockReset();
  onOpenIdeas.mockReset();
  vi.useRealTimers();
});

describe("Track in the address", () => {
  it("reads its filters, and leaves out what means nothing", () => {
    expect(trackFromSearch(new URLSearchParams("view=track&tk_q=oak&tk_step=awaiting&tk_from=2026-12-01&tk_to=2026-12-31&tk_page=2"))).toEqual({ q: "oak", step: "awaiting", from: "2026-12-01", to: "2026-12-31", page: 2 });
    expect(trackFromSearch(new URLSearchParams("tk_step=done&tk_from=2026-02-30&tk_page=0&tk_idea=a/b"))).toEqual({});
    expect(trackFromSearch(new URLSearchParams("tk_from=2026-12-10&tk_to=2026-12-01"))).toEqual({ from: "2026-12-10" });
  });

  it("keeps the other parameters, and takes its own away on leaving", () => {
    const q = withTrack("post=p1&cf_me=1&tk_page=3", { step: "brief" });
    expect(q).toBe("post=p1&cf_me=1&view=track&tk_step=brief");
    expect(withTrack(q, null)).toBe("post=p1&cf_me=1");
    expect(trackHref("i1")).toBe("/calendar?view=track&tk_idea=i1");
    expect(trackUrl("/b", { q: "a&b", page: 2 }, 50)).toBe("/b/opportunities/track?q=a%26b&page=2&rest=50");
  });

  it("moves the other end of the days along, and starts at page one", () => {
    expect(withDay({ from: "2026-12-01", to: "2026-12-05", page: 3 }, "from", "2026-12-10")).toEqual({ from: "2026-12-10", to: "2026-12-10" });
    expect(withDay({ from: "2026-12-01" }, "from", "")).toEqual({});
  });

  it("is offered with the ideas only", () => {
    expect(offeredView(parseCalendarView("track"), true, true)).toBe("track");
    expect(offeredView(parseCalendarView("track"), true, false)).toBe("list");
  });
});

describe("the Track view", () => {
  it("says where an idea's posts are, and shows them when it is opened", async () => {
    await show(answer({ ideas: [idea("a", [post("1"), post("2", { status: "BRIEF_READY", step: "writing" }), post("3", { status: "BRIEF_READY", step: "writing" })])] }));
    const row = screen.getByRole("button", { name: /Idea a/ });
    expect(row.textContent).toContain("Planned");
    expect(row.textContent).toContain("3 posts");
    expect(row.textContent).toContain("2 being written, 1 waiting for approval");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Post 1")).toBeNull();
    fireEvent.click(row);
    const list = within(screen.getByRole("list", { name: "Posts from Idea a" }));
    const first = list.getByRole("button", { name: /Post 1/ });
    expect(first.textContent).toContain("@oak");
    expect(first.textContent).toContain("Waiting for approval");
    expect(first.textContent).toContain("Stage 4 of 7");
    fireEvent.click(first);
    expect(onOpen).toHaveBeenCalledWith("1");
  });

  it("opens the rows a filter found posts in, and says when others are left out", async () => {
    await show(answer({ ideas: [idea("a", [post("1")], { postCount: 4 })] }), "view=track&tk_step=awaiting");
    expect(m.request.mock.calls[0][0]).toBe(`/b${base}/opportunities/track?step=awaiting`);
    expect(screen.getByRole("button", { name: /Post 1/ })).toBeTruthy();
    expect(screen.getByText("1 of 4 posts match the filters.")).toBeTruthy();
  });

  it("keeps the last answer as it was while a new filter's is on its way", async () => {
    const r = await show(answer({ ideas: [idea("a", [post("1")])] }));
    m.request.mockImplementation(() => new Promise(() => {}));
    m.search = "view=track&tk_step=brief";
    r.rerender(view());
    await settle();
    expect(screen.getByRole("button", { name: /Idea a/ }).getAttribute("aria-expanded")).toBe("false");
  });

  it("offers Plan post on a shortlisted idea with no post, only to a person who may", async () => {
    m.plan = vi.fn();
    const ideas = [idea("a", [], { status: "SHORTLISTED" } as Partial<TrackIdea>), idea("b", [], { status: "SHORTLISTED", inWorkflow: true } as Partial<TrackIdea>), idea("c", [])];
    await show(answer({ ideas }));
    expect(screen.getAllByRole("button", { name: /^Plan post/ })).toHaveLength(1);
    expect(screen.getByText("Waiting in a workflow")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Plan post: Idea a" }));
    expect(m.plan).toHaveBeenCalledWith("a");
    cleanup();
    m.plan = undefined;
    base++;
    await show(answer({ ideas }));
    expect(screen.queryByRole("button", { name: /^Plan post/ })).toBeNull();
  });

  it("says what to do next with no posts, and with nothing at all", async () => {
    await show(answer({ ideas: [idea("a", [])] }));
    expect(screen.getByText(/No posts yet\. Shortlist an idea/)).toBeTruthy();
    expect(screen.getByText("To decide")).toBeTruthy();
    cleanup();
    base++;
    await show(answer());
    expect(screen.getByText("Nothing to follow yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Scout.s ideas/ }));
    expect(onOpenIdeas).toHaveBeenCalled();
  });

  it("says when a link's idea is gone, or when nothing matches", async () => {
    await show(answer(), "view=track&tk_idea=gone");
    expect(screen.getByText(/isn.t on the list any more/)).toBeTruthy();
    cleanup();
    base++;
    await show(answer(), "view=track&tk_q=zzz");
    expect(screen.getByText("No ideas or posts match these filters.")).toBeTruthy();
  });

  it("LinkedIn: by hand as the server says, or from one that doesn't say; else its Page", async () => {
    const li = (id: string, over: object) => post(id, { channel: "LINKEDIN_POST", ...over });
    const posts = [li("l1", { account: null, channelByHand: true }), li("l2", { account: null }), li("l3", { account: "Oak Page", channelByHand: false })];
    await show(answer({ rest: { postCount: 3, steps: { awaiting: 3 }, nextAt: null, posts, matched: 3 } }));
    fireEvent.click(screen.getByRole("button", { name: /Not from an idea/ }));
    const said = (id: string) => screen.getByRole("button", { name: new RegExp(`Post ${id}`) }).textContent!;
    expect([said("l1"), said("l2")].every((t) => t.includes("Posted by hand"))).toBe(true);
    expect(said("l3")).toContain("Oak Page");
    expect(said("l3")).not.toContain("by hand");
  });

  it("keeps the posts not from an idea in one group, and reads more of them", async () => {
    const rest = { postCount: 30, steps: { awaiting: 30 }, nextAt: null, posts: [post("r1", { account: null })], matched: 30 };
    await show(answer({ rest }));
    fireEvent.click(screen.getByRole("button", { name: /Not from an idea/ }));
    expect(screen.getByRole("button", { name: /Post r1/ }).textContent).toContain("No account yet");
    fireEvent.click(screen.getByRole("button", { name: "Show more posts" }));
    await settle();
    expect(String(m.request.mock.calls.at(-1)![0])).toContain("rest=50");
  });

  it("says a failed first read, and keeps the last answer on a later one", async () => {
    await show(new Error("down"));
    expect(screen.getByRole("button", { name: /Try again|Retry/ })).toBeTruthy();
    cleanup();
    base++;
    const r = await show(answer({ ideas: [idea("a", [post("1")])] }));
    m.request.mockRejectedValue(new Error("down"));
    r.rerender(view({ selectedId: "1" }));
    await settle();
    expect(screen.getByRole("button", { name: /Idea a/ })).toBeTruthy();
    expect(screen.getByText(/Showing the last update/)).toBeTruthy();
  });

  it("reads again when a post opens or closes", async () => {
    const r = await show(answer({ ideas: [idea("a", [post("1")])] }));
    const n = m.request.mock.calls.length;
    r.rerender(view({ selectedId: "1" }));
    await settle();
    expect(m.request.mock.calls.length).toBe(n + 1);
  });

  it("waits with a typed day past the other end until the field is left, and takes a picked one at once", async () => {
    await show(answer({ ideas: [idea("a", [post("1")])] }), "view=track&tk_from=2026-12-10&tk_to=2026-12-20");
    const to = screen.getByLabelText("To");
    fireEvent.keyDown(to, { key: "2" });
    fireEvent.change(to, { target: { value: "2026-12-02" } }); // the "2" of 25
    expect(window.location.search).toBe("?view=track&tk_from=2026-12-10&tk_to=2026-12-20");
    fireEvent.blur(to);
    expect(window.location.search).toBe("?view=track&tk_from=2026-12-02&tk_to=2026-12-02");
    window.history.replaceState(null, "", "/calendar?view=track&tk_from=2026-12-10&tk_to=2026-12-20");
    fireEvent.pointerDown(to);
    fireEvent.change(to, { target: { value: "2026-12-05" } });
    expect(window.location.search).toBe("?view=track&tk_from=2026-12-05&tk_to=2026-12-05");
  });

  it("doesn't bring back a search that was still waiting when the filters were cleared", async () => {
    await show(answer({ ideas: [idea("a", [post("1")])] }), "view=track&tk_step=awaiting");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "oak" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(window.location.search).toBe("?view=track");
  });

  it("puts the filter in the address", async () => {
    await show(answer({ ideas: [idea("a", [post("1")])] }), "view=track&tk_page=2&post=p9");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "0002-12-10" } });
    expect(window.location.search).toContain("tk_page=2"); // half typed: not a day yet
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-10" } });
    expect(window.location.search).toBe("?post=p9&view=track&tk_from=2026-12-10");
  });
});

describe("the words", () => {
  it("says how many posts are at each step", () => {
    expect(stepsText({ attention: 1, check: 2 })).toBe("2 in the quality check, 1 needs fixes");
  });

  it("links an idea to Track, where Track is offered", () => {
    const { rerender } = render(<FeaturesProvider features={["scout-ideas"]}><TrackIdeaLink id="i1" title="Oak" /></FeaturesProvider>);
    expect(screen.getByRole("link", { name: "Track this idea: Oak" }).getAttribute("href")).toBe("/calendar?view=track&tk_idea=i1");
    rerender(<FeaturesProvider features={[]}><TrackIdeaLink id="i1" title="Oak" /></FeaturesProvider>);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

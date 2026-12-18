// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/calendar",
  useSearchParams: () => new URLSearchParams(""),
}));

import { PreviewView } from "@/components/calendar/preview-view";
import { offeredView, parseCalendarView } from "@/components/calendar/calendar-skeletons";

const latest = { version: 1, packageHash: "h", body: {}, byPerson: false, check: null, review: null };
const post = (id: string, channel: string, hour: number, over: object = {}) => ({ id, title: `Post ${id}`, channel, status: "AWAITING_APPROVAL", scheduledFor: `2026-12-16T${String(hour).padStart(2, "0")}:00:00.000Z`, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest, ...over });
const POSTS = [post("a", "X_POST", 8), post("b", "FACEBOOK_POST", 9), post("c", "X_POST", 10), post("d", "THREADS_POST", 11, { latest: null })];

const answer = (id: string, over: object = {}) => ({
  item: { id, title: id, channel: "X_POST", status: "AWAITING_APPROVAL", studio: false, scheduledFor: null, plannedBoardName: null, connectionId: null },
  brandName: "Oak", accounts: [], versions: [{ version: 1, state: "none" }], attempts: [],
  version: { version: 1, state: "none", latest: true, quality: null, readiness: null, timeZone: "UTC", text: `Text of ${id}`, frames: [], story: null, video: null, pictures: [], fields: { platform: "x", text: `Text of ${id}`, pictures: [] } },
  ...over,
});
const previewReads = () => m.request.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/preview"));
const read = () => previewReads().map((u) => u.split("/")[3]);
const monthReads = () => m.request.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("content?from="));

let base = 0;
const NO_LINK = { day: null, show: null, own: false };
const view = (over: object = {}) => (
  <PreviewView base={`/b${base}`} filter={{}} me={null} month={{ y: 2026, m: 11 }} zones={{ brand: "UTC", viewer: "UTC" }} openId={null} onOpen={() => {}} onItems={() => {}} onClearFilters={() => {}} undated={[]} newPost={null} todayPress={0} canApprove={false} link={NO_LINK} onShown={() => {}} {...over} />
);
// More than once: React commits the month's answer as the first ends, only then does the wait before the post's read start, and after it the next post's.
const settle = async () => {
  for (let n = 0; n < 3; n++) await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
};
const queue = () => screen.getByRole("listbox", { name: /^Posts/ });
const selected = () => within(queue()).getByRole("option", { selected: true }).textContent;
// The arrows show twice in the page (narrow and wide); CSS shows one.
const next = () => fireEvent.click(screen.getAllByRole("button", { name: "Next post" })[0]);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  base++;
  m.request.mockImplementation(async (url: string) => (url.includes("/preview") ? answer(/content\/(\w+)\/preview/.exec(url)![1]) : { items: POSTS }));
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  vi.useRealTimers();
});

describe("the calendar's Preview", () => {
  it("also on: goes to a post made together with it that has no date, and says so", async () => {
    const together = { brief: { group: "g" } };
    m.request.mockImplementation(async (url: string) => (url.includes("/preview") ? answer(/content\/(\w+)\/preview/.exec(url)![1]) : { items: [post("a", "X_POST", 8, together), POSTS[1]] }));
    render(view({ undated: [post("u", "THREADS_POST", 9, { ...together, scheduledFor: null })] }));
    await settle();
    expect(selected()).toContain("Post a");
    fireEvent.click(screen.getByRole("button", { name: /Threads.*No date/ }));
    await settle();
    expect(selected()).toContain("Post u");
  });

  it("also on: finds one the channel filter hides, and opens it in the review panel", async () => {
    const together = { brief: { group: "g" } };
    const onOpen = vi.fn();
    m.request.mockImplementation(async (url: string) => (url.includes("/preview") ? answer(/content\/(\w+)\/preview/.exec(url)![1]) : { items: [post("a", "X_POST", 8, together), post("b", "FACEBOOK_POST", 9, together)] }));
    render(view({ filter: { channel: "X_POST" }, onOpen, list: [post("u", "THREADS_POST", 9, { ...together, scheduledFor: null })] }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Facebook.*Post b/ }));
    expect(onOpen).toHaveBeenCalledWith("b");
    fireEvent.click(screen.getByRole("button", { name: /Threads.*No date/ }));
    expect(onOpen).toHaveBeenCalledWith("u");
  });

  it("opens on one month read, one post read, then the next one's", async () => {
    render(view());
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    await act(async () => void (await vi.advanceTimersByTimeAsync(150)));
    expect(previewReads()).toEqual([`/b${base}/content/a/preview`]);
    await settle();
    await settle();
    expect(monthReads()).toHaveLength(1);
    expect(previewReads()).toEqual([`/b${base}/content/a/preview`, `/b${base}/content/b/preview`]);
    expect(screen.getAllByText("Text of a").length).toBeGreaterThan(0);
  });

  it("reads only the post one stops at, and none for a post without a draft", async () => {
    render(view());
    await settle();
    next();
    next();
    await settle();
    expect(read()).toEqual(["a", "b", "c"]);
    next();
    await settle();
    expect(screen.getByText("No draft yet")).toBeTruthy();
    expect(previewReads()).toHaveLength(3);
    next(); // the end of the day
    expect(selected()).toContain("Post d");
  });

  it("reads nothing again for a post it has, one changed since, and not a failure", async () => {
    let posts = POSTS, down = true;
    m.request.mockImplementation(async (url: string) => {
      if (!url.includes("/preview")) return { items: posts };
      if (url.includes("/b/") && down) throw new Error("down");
      return answer(/content\/(\w+)\/preview/.exec(url)![1]);
    });
    render(view());
    await settle();
    expect(read()).toEqual(["a", "b"]);
    down = false;
    next(); // its advance read failed: read again
    await settle();
    expect(read()).toEqual(["a", "b", "b", "c"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Previous post" })[0]);
    expect(screen.getAllByText("Text of a").length).toBeGreaterThan(0); // at once
    await settle();
    expect(read()).toHaveLength(4);
    posts = POSTS.map((p) => (p.id === "a" ? { ...p, latest: { ...latest, version: 2 } } : p));
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
    await settle();
    expect(read()).toEqual(["a", "b", "b", "c", "a"]);
  });

  it("drops a late answer for a post no longer selected", async () => {
    let late: (v: unknown) => void = () => {};
    m.request.mockImplementation((url: string) => (url.includes("/a/preview") ? new Promise((r) => (late = r)) : Promise.resolve(url.includes("/preview") ? answer("b") : { items: POSTS })));
    render(view());
    await settle();
    next();
    await settle();
    await act(async () => late(answer("a")));
    expect(screen.queryByText("Text of a")).toBeNull();
    expect(screen.getAllByText("Text of b").length).toBeGreaterThan(0);
  });

  it("shows the version that went out when it isn't the latest", async () => {
    const at = { status: "PUBLISHED", at: "2026-12-16T08:00:00Z", version: 1 };
    m.request.mockImplementation(async (url: string) => {
      if (!url.includes("/preview")) return { items: POSTS };
      const r = answer("a", { attempts: [at], versions: [{ version: 2, state: "none" }, { version: 1, state: "approvedEarlier" }] });
      return { ...r, version: { ...r.version, version: url.endsWith("?v=1") ? 1 : 2, latest: !url.endsWith("?v=1") } };
    });
    render(view());
    await settle();
    expect(read().filter((id) => id === "a")).toHaveLength(2);
    expect(screen.getByText(/Showing v1, the version that went out/)).toBeTruthy();
  });

  it("says publishing is blocked only for a fault: not for a scheduled post, one awaiting approval or one posted by hand", async () => {
    const blockers = ["approval", "manual", "account"].map((code) => ({ code, message: `Because ${code}`, action: null }));
    const read = (status: string) => async (url: string) => {
      if (!url.includes("/preview")) return { items: POSTS };
      const r = answer("a");
      return { ...r, item: { ...r.item, status }, version: { ...r.version, readiness: { ready: false, blockers } } };
    };
    m.request.mockImplementation(read("AWAITING_APPROVAL"));
    const first = render(view());
    await settle();
    expect(screen.getByText("Publishing blocked: 1 reason")).toBeTruthy();
    expect(screen.queryByText("Because approval")).toBeNull();
    first.unmount();
    base++;
    m.request.mockImplementation(read("SCHEDULED"));
    render(view());
    await settle();
    expect(screen.queryByText(/Publishing blocked/)).toBeNull();
  });

  it("offers Clear filters when a product filter leaves nothing", async () => {
    m.request.mockImplementation(async () => ({ items: [] }));
    render(view({ filter: { product: ["p1"] } }));
    await settle();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeTruthy();
  });

  it("moves with Up and Down, filters by channel tab, and keeps the day", async () => {
    render(view());
    await settle();
    fireEvent.keyDown(queue(), { key: "ArrowDown" });
    expect(selected()).toContain("Post b");
    fireEvent.click(screen.getByRole("radio", { name: "X (2)" }));
    expect(within(queue()).getAllByRole("option")).toHaveLength(2);
    expect(selected()).toContain("Post c"); // the same place: 2 of 2
    expect(screen.getByRole("option", { name: /16 .*4 posts|Dec 16.*4 posts/, selected: true })).toBeTruthy();
  });

  it("with the review panel open: asks it to move, and moves only when it has", async () => {
    const onOpen = vi.fn();
    const { rerender } = render(view({ openId: "a", onOpen }));
    await settle();
    next();
    expect(onOpen).toHaveBeenLastCalledWith("b");
    expect(selected()).toContain("Post a"); // the person stayed
    fireEvent.click(screen.getByRole("radio", { name: "X (2)" }));
    expect(selected()).toContain("Post a");
    rerender(view({ openId: "c", onOpen }));
    expect(selected()).toContain("Post c");
    fireEvent.click(screen.getByRole("radio", { name: "Threads (1)" }));
    expect(onOpen).toHaveBeenLastCalledWith("d");
    expect(screen.getByRole("radio", { name: "X (2)" })).toHaveProperty("checked", true);
    rerender(view({ openId: "d", onOpen }));
    expect(screen.getByRole("radio", { name: "Threads (1)" })).toHaveProperty("checked", true);
    rerender(view({ onOpen })); // closed: the same post stays
    expect(selected()).toContain("Post d");
  });

  it("ends the days with the posts without a date, as a queue like a day's", async () => {
    const undated = [post("v", "X_POST", 8, { scheduledFor: null }), post("u", "FACEBOOK_POST", 8, { scheduledFor: null })];
    const { rerender } = render(view());
    await settle();
    expect(screen.queryByRole("option", { name: /^No date/ })).toBeNull();
    rerender(view({ undated }));
    const days = () => within(screen.getByRole("listbox", { name: "Days" }));
    expect(days().getAllByRole("option").at(-1)!.textContent).toBe("No date · 2");
    fireEvent.keyDown(screen.getByRole("listbox", { name: "Days" }), { key: "End" });
    expect(selected()).toContain("Post u");
    next();
    expect(selected()).toContain("Post v");
    expect(screen.getByRole("radio", { name: "Facebook (1)" })).toBeTruthy();
    rerender(view({ undated, month: { y: 2027, m: 0 } })); // paged: out of them
    await settle();
    expect(days().getByRole("option", { name: "No date · 2" }).getAttribute("aria-selected")).toBe("false");
  });

  it("goes to the same idea's other posts, other days included, and keeps keyboard focus", async () => {
    const idea = { opportunity: { title: "Summer" }, opportunityId: "i1" };
    const other = post("e", "PINTEREST_PIN", 9, { ...idea, scheduledFor: "2026-12-20T09:00:00.000Z" });
    m.request.mockImplementation(async (url: string) => (url.includes("/preview") ? answer("a") : { items: [post("a", "X_POST", 8, idea), POSTS[1], other] }));
    render(view());
    await settle();
    const button = screen.getByRole("button", { name: /^Pinterest.*Post e$/ });
    button.focus();
    fireEvent.click(button);
    expect(selected()).toContain("Post e");
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Post preview" }));
    fireEvent.click(screen.getByRole("button", { name: /^X.*Post a$/ }));
    expect(selected()).toContain("Post a");
    next(); // no idea of its own
    expect(screen.queryByText("Also on")).toBeNull();
  });

  it("offers the next one waiting to people who approve, and asks an open review panel to move", async () => {
    const name = "Review the next one waiting";
    const items = [POSTS[0], { ...POSTS[1], status: "SCHEDULED" }, post("e", "X_POST", 9, { scheduledFor: "2026-12-20T09:00:00.000Z" })];
    m.request.mockImplementation(async (url: string) => (url.includes("/preview") ? answer("a") : { items }));
    const onOpen = vi.fn();
    const { rerender } = render(view());
    await settle();
    expect(screen.queryByRole("button", { name })).toBeNull();
    rerender(view({ canApprove: true }));
    const button = screen.getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
    expect(selected()).toContain("Post e");
    expect(document.activeElement).toBe(button);
    fireEvent.click(button); // round to the earliest
    expect(selected()).toContain("Post a");
    rerender(view({ canApprove: true, openId: "a", onOpen }));
    fireEvent.click(screen.getByRole("button", { name }));
    expect(onOpen).toHaveBeenLastCalledWith("e");
    expect(selected()).toContain("Post a"); // until the panel has moved
    rerender(view({ canApprove: true, openId: "e", onOpen }));
    expect(selected()).toContain("Post e");
  });

  it("says when the filters hide the day's posts, and brings the post back when they are cleared", async () => {
    const { rerender } = render(view());
    await settle();
    next();
    rerender(view({ filter: { status: "published" } }));
    expect(screen.getByText("No posts match these filters")).toBeTruthy();
    rerender(view());
    expect(selected()).toContain("Post b");
  });
});

describe("the remembered view", () => {
  it("reads preview as Month without the flag, and anything unknown as List", () => {
    expect(offeredView(parseCalendarView("preview"), true)).toBe("preview");
    expect(offeredView(parseCalendarView("preview"), false)).toBe("month");
    expect(offeredView(parseCalendarView("month"), false)).toBe("month");
    expect(parseCalendarView("week")).toBe("list");
    expect(parseCalendarView(null)).toBe("list");
  });
});

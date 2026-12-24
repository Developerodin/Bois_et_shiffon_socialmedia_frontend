// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A day without posts in the calendar's Preview: picking it, and what its planner shows and opens. */
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/calendar",
  useSearchParams: () => new URLSearchParams(""),
}));

import { PreviewView } from "@/components/calendar/preview-view";
import { setUnsaved } from "@/components/context/unsaved";
import { FeaturesProvider } from "@/components/shell/features";

const latest = { version: 1, packageHash: "h", body: { caption: "Oak", hashtags: [] }, byPerson: false, check: null, review: null };
const post = (id: string, scheduledFor: string | null, over: object = {}) => ({ id, title: `Post ${id}`, channel: "X_POST", status: "AWAITING_APPROVAL", scheduledFor, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest, ...over });
// Tue 15 Dec is today; Wed 16 has two posts, Mon 14 one that is published.
const POSTS = [post("a", "2026-12-16T08:00:00.000Z"), post("b", "2026-12-16T09:00:00.000Z", { channel: "FACEBOOK_POST" }), post("out", "2026-12-14T09:00:00.000Z", { status: "PUBLISHED" })];
const idea = (id: string, over: object = {}) => ({ id, title: `Idea ${id}`, channels: ["X_POST"], status: "SHORTLISTED", ...over });
const conn = (provider: string, status = "ACTIVE") => ({ id: provider, provider, status, displayName: provider });
const CONNS = { list: [conn("X"), conn("INSTAGRAM"), conn("PINTEREST", "EXPIRED")], names: new Map() };
const START = { idea: { id: "i1", title: "Idea i1", angle: "" }, timeZone: "UTC", posts: [], channels: [{ channel: "X_POST", suggested: true, accounts: [{ connectionId: "x", name: "@oak" }], next: "2026-12-29T10:00:00.000Z" }] };

let base = 0;
let month: () => Promise<object>;
let ideas: () => Promise<object>;
const urls = () => m.request.mock.calls.map((c) => String(c[0]));
const on = { onOpen: vi.fn(), onNewPost: vi.fn(), onAgents: vi.fn(), onOpenIdeas: vi.fn(), onClose: vi.fn(), onOtherMonth: vi.fn(), onClearFilters: vi.fn(), onShown: vi.fn() };
const NO_LINK = { day: null, show: null, own: false };
const ALL = ["content.create", "agents.run", "agents.read"];
const view = ({ perms = ALL, conns = CONNS, ...over }: Record<string, unknown> = {}, features = ["scout-ideas"]) => (
  <FeaturesProvider features={features as never}>
    <PreviewView
      base={`/p${base}`} filter={{}} me={null} month={{ y: 2026, m: 11 }} zones={{ brand: "UTC", viewer: "UTC" }} openId={null} onItems={() => {}} undated={[]} newPost={null} todayPress={0} canApprove={false} link={NO_LINK}
      onOpen={on.onOpen} onClearFilters={on.onClearFilters} onShown={on.onShown} onClose={on.onClose} onOtherMonth={on.onOtherMonth}
      planner={{ perms, conns, onNewPost: on.onNewPost, onAgents: on.onAgents, onOpenIdeas: on.onOpenIdeas } as never}
      {...over}
    />
  </FeaturesProvider>
);
const settle = async () => { for (let n = 0; n < 4; n++) await act(async () => void (await vi.advanceTimersByTimeAsync(200))); };
const days = () => screen.getByRole("listbox", { name: "Days" });
const pick = async (d: number) => { fireEvent.click(within(days()).getAllByRole("option")[d - 1]!); await settle(); };
const planner = () => document.querySelector<HTMLElement>("[data-day-planner]");
const inside = () => within(planner()!);
const show = async (d: number, over = {}, features?: string[]) => { const r = render(view(over, features)); await settle(); await pick(d); return r; };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  base++;
  Object.values(on).forEach((f) => f.mockReset());
  month = async () => ({ items: POSTS });
  ideas = async () => ({ opportunities: [idea("held", { inWorkflow: true }), idea("i1"), idea("i2"), idea("i3")], total: 4, nextCursor: null });
  m.request.mockImplementation(async (url: string) => {
    if (url.includes("content?from=")) return month();
    if (url.endsWith("/plan")) return START;
    if (url.includes("/opportunities")) return ideas();
    if (url.includes("time-zone")) return { timeZone: "UTC", timeZoneSet: true };
    if (/\/content$/.test(url)) return { items: [] };
    if (url.includes("/preview")) throw new Error("no preview here");
    return { agents: [], channels: [], alsoOn: [] };
  });
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a day without posts", () => {
  it("can be picked by click and keys, names itself in the address, and reads the ideas only then", async () => {
    render(view());
    await settle();
    expect(planner()).toBeNull();
    expect(urls().some((u) => u.includes("/opportunities"))).toBe(false);
    days().focus();
    fireEvent.keyDown(days(), { key: "ArrowRight" });
    await settle();
    expect(inside().getByRole("heading", { level: 3 }).textContent).toContain("17");
    expect(inside().getByText("No posts scheduled")).toBeTruthy();
    expect(document.activeElement).toBe(days());
    expect(on.onShown).toHaveBeenLastCalledWith({ day: "2026-12-17", show: null });
    expect(urls().filter((u) => u.includes("status=shortlisted&limit=20"))).toHaveLength(1);
    fireEvent.keyDown(days(), { key: "ArrowLeft" });
    await settle();
    expect(planner()).toBeNull();
  });

  it("offers a post and the agents on that day, and the ideas", async () => {
    await show(17);
    fireEvent.click(inside().getByRole("button", { name: "New post on this day" }));
    fireEvent.click(inside().getByRole("button", { name: "Generate with agents" }));
    fireEvent.click(inside().getByRole("button", { name: "Explore ideas" }));
    expect(on.onNewPost).toHaveBeenCalledWith("2026-12-17");
    expect(on.onAgents).toHaveBeenCalledWith("2026-12-17");
    expect(on.onOpenIdeas).toHaveBeenCalled();
    await pick(15); // today: the agents start tomorrow at the earliest
    expect(inside().getByText("Today")).toBeTruthy();
    expect(inside().queryByRole("button", { name: "Generate with agents" })).toBeNull();
  });

  it("offers nothing to schedule once it is over, or to someone who may not", async () => {
    await show(10);
    expect(inside().getByText(/This day is over/)).toBeTruthy();
    for (const name of [/New post/, /Generate/, /Repurpose/, /Plan post/]) expect(inside().queryByRole("button", { name })).toBeNull();
    expect(inside().getByRole("complementary", { name: "The week" })).toBeTruthy();
    cleanup();
    base++;
    await show(17, { perms: [], planner: { perms: [], conns: "hidden" }, undated: [post("u", null)] });
    expect(inside().getByRole("button", { name: "Open post: Post u" })).toBeTruthy();
    expect(inside().queryByRole("button", { name: /New post|Generate|Repurpose|Plan post|Set date|Explore/ })).toBeNull();
    expect(inside().queryByText("Connected channels")).toBeNull();
  });

  it("counts the week and names what is free, and each connected channel", async () => {
    await show(17);
    expect(inside().getByText("3 posts on 2 days, 1 published")).toBeTruthy();
    expect(inside().getByText("Nothing on Tue, Thu, Fri, Sat and Sun")).toBeTruthy();
    const rows = within(inside().getByRole("list", { name: "Connected channels" })).getAllByRole("listitem").map((r) => r.textContent);
    expect(rows).toEqual(["InstagramNothing planned this week", expect.stringMatching(/^Pinterest.*Nothing planned this week$/), "X2 posts"]);
    fireEvent.click(inside().getByRole("button", { name: /18 .*0 posts|18, 0 posts/ }));
    expect(inside().getByRole("heading", { level: 3 }).textContent).toContain("18");
    const full = inside().getByRole("button", { name: /16.*2 posts/ });
    full.focus();
    fireEvent.click(full);
    await settle();
    expect(planner()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Post preview" }));
  });

  it("asks for the other month when its week reaches into one", async () => {
    await show(31);
    fireEvent.click(inside().getByRole("button", { name: /Friday.*0 posts/ }));
    expect(on.onOtherMonth).toHaveBeenCalledWith("2027-01-01");
  });

  it("claims no free days from a month that was cut", async () => {
    month = async () => ({ items: POSTS, truncated: true });
    await show(17);
    expect(inside().queryByText(/^Nothing on/)).toBeNull();
    expect(inside().queryByText("Nothing planned this week")).toBeNull();
    expect(inside().getByText(/first 500 posts are counted/)).toBeTruthy();
  });

  it("a month without posts opens on today, else on its 1st", async () => {
    month = async () => ({ items: [] });
    const { rerender } = render(view());
    await settle();
    expect(inside().getByText("Nothing planned this month")).toBeTruthy();
    expect(on.onShown).toHaveBeenLastCalledWith({ day: "2026-12-15", show: null });
    rerender(view({ month: { y: 2027, m: 1 } }));
    await settle();
    expect(on.onShown).toHaveBeenLastCalledWith({ day: "2027-02-01", show: null });
  });
});

describe("what waits for a day", () => {
  it("shortlisted ideas: a few, then all, a held one last without a button; Plan post starts on the day", async () => {
    await show(17);
    expect(inside().getByRole("heading", { name: "Shortlisted ideas (4)" })).toBeTruthy();
    expect(inside().getAllByRole("button", { name: /^Plan post/ })).toHaveLength(3);
    expect(inside().queryByText("Idea held")).toBeNull();
    fireEvent.click(inside().getByRole("button", { name: "Show all 4 ideas" }));
    expect(inside().getByText("Waiting in a workflow")).toBeTruthy();
    fireEvent.click(inside().getByRole("button", { name: "Plan post: Idea i1" }));
    await settle();
    expect((within(screen.getByRole("dialog")).getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-17");
    expect((within(screen.getByRole("dialog")).getByLabelText(/^Time/) as HTMLInputElement).value).toBe("10:00");
    // A post lands on the day meanwhile: the window stays.
    month = async () => ({ items: [...POSTS, post("new", "2026-12-17T08:00:00.000Z")] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await settle();
    expect(planner()).toBeNull();
  });

  it("a failed read of the ideas leaves the rest", async () => {
    ideas = async () => { throw new Error("down"); };
    await show(17, { undated: [post("u", null)] });
    expect(inside().getByText(/Couldn.t load the shortlisted ideas/)).toBeTruthy();
    expect(inside().getByRole("button", { name: "Set date: Post u" })).toBeTruthy();
    expect(inside().getByText("3 posts on 2 days, 1 published")).toBeTruthy();
  });

  it("no ideas with their flag off", async () => {
    await show(17, {}, []);
    expect(inside().queryByRole("heading", { name: /Shortlisted ideas/ })).toBeNull();
    expect(urls().some((u) => u.includes("/opportunities"))).toBe(false);
  });

  it("drafts: their status, opening one, and Set date starting on the day, also with the ideas' flag off", async () => {
    await show(17, { undated: [post("u", null, { status: "APPROVED" }), post("r", null, { status: "REJECTED" })] }, []);
    expect(inside().getByRole("heading", { name: "Drafts without a date (1)" })).toBeTruthy();
    const row = inside().getByRole("list", { name: /Drafts/ });
    expect(row.textContent).toContain("Approved");
    fireEvent.click(within(row).getByRole("button", { name: "Open post: Post u" }));
    expect(on.onOpen).toHaveBeenCalledWith("u");
    fireEvent.click(within(row).getByRole("button", { name: "Set date: Post u" }));
    await settle();
    const dialog = within(screen.getByRole("dialog"));
    expect((dialog.getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-17");
    expect((dialog.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("repurpose: a published post opens Add channel, and says its copy has no date", async () => {
    await show(17);
    fireEvent.click(inside().getByRole("button", { name: "Repurpose a post" }));
    expect(document.activeElement).toBe(inside().getByRole("heading", { name: "Repurpose a post" }));
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    expect(inside().getByText(/without a date yet, approved on its own/)).toBeTruthy();
    fireEvent.keyDown(inside().getByRole("button", { name: "Add channel" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
    m.request.mockImplementationOnce(async () => ({ id: "copy", repeated: false }));
    fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
    await settle();
    const sent = m.request.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "POST")!;
    expect(sent[0]).toBe(`/p${base}/content/out`);
    expect(JSON.parse(String((sent[1] as RequestInit).body))).toMatchObject({ action: "addChannel", tick: "threads" });
  });
});

describe("the filters", () => {
  it("a channel applies to all of it, and says so", async () => {
    await show(17, { filter: { channel: "instagram" }, list: [post("ig", null, { channel: "INSTAGRAM_POST" }), post("x", null)] });
    expect(inside().getByText("No Instagram posts scheduled")).toBeTruthy();
    expect(inside().getByText(/Showing Instagram only/)).toBeTruthy();
    expect(inside().getByRole("button", { name: "Open post: Post ig" })).toBeTruthy();
    expect(inside().queryByRole("button", { name: "Open post: Post x" })).toBeNull();
    expect(urls().some((u) => u.includes("status=shortlisted&platforms=instagram"))).toBe(true);
    expect(within(inside().getByRole("list", { name: "Connected channels" })).getAllByRole("listitem")).toHaveLength(1);
    await pick(16);
    expect(inside().getByText(/2 posts on other channels this day/)).toBeTruthy();
  });

  it("another filter that hides the posts is never called a free day", async () => {
    await show(16, { filter: { status: "published" } });
    expect(planner()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(on.onClearFilters).toHaveBeenCalled();
  });
});

describe("with the review panel open", () => {
  it("closes it and shows the day, after asking about unsaved edits", async () => {
    const { rerender } = render(view({ openId: "a" }));
    await settle();
    const edit = Symbol();
    setUnsaved(edit, true);
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    await pick(17);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(on.onClose).not.toHaveBeenCalled();
    // Kept editing: closing the panel later doesn't jump there.
    rerender(view());
    await settle();
    expect(planner()).toBeNull();
    rerender(view({ openId: "a" }));
    ask.mockReturnValue(true);
    on.onClose.mockImplementation(() => rerender(view()));
    fireEvent.click(within(days()).getAllByRole("option")[16]!);
    await settle();
    expect(on.onClose).toHaveBeenCalledTimes(1);
    expect(inside().getByRole("heading", { level: 3 }).textContent).toContain("17");
    setUnsaved(edit, false);
  });
});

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
import { clearToasts, currentToasts, Toaster } from "@/components/ui/toast";
import { channelStates } from "@/lib/social-channels";

const latest = { version: 1, packageHash: "h", body: { caption: "Oak", hashtags: [] }, byPerson: false, check: null, review: null };
const post = (id: string, scheduledFor: string | null, over: object = {}) => ({ id, title: `Post ${id}`, channel: "X_POST", status: "AWAITING_APPROVAL", scheduledFor, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest, ...over });
// Tue 15 Dec is today; Wed 16 has two posts, Mon 14 one that is published.
const POSTS = [post("a", "2026-12-16T08:00:00.000Z"), post("b", "2026-12-16T09:00:00.000Z", { channel: "FACEBOOK_POST" }), post("out", "2026-12-14T09:00:00.000Z", { status: "PUBLISHED" })];
const idea = (id: string, over: object = {}) => ({ id, title: `Idea ${id}`, channels: ["X_POST"], status: "SHORTLISTED", ...over });
const conn = (provider: string, status = "ACTIVE") => ({ id: provider, provider, status, displayName: provider });
const CONNS = { list: [conn("X"), conn("INSTAGRAM"), conn("PINTEREST", "EXPIRED")], names: new Map() };
const PILLS = ["instagram", "facebook", "PINTEREST_PIN", "THREADS_POST", "LINKEDIN_POST", "X_POST", "YOUTUBE_VIDEO"];
const START = { idea: { id: "i1", title: "Idea i1", angle: "" }, timeZone: "UTC", posts: [], channels: [{ channel: "X_POST", suggested: true, accounts: [{ connectionId: "x", name: "@oak" }], next: "2026-12-29T10:00:00.000Z" }] };

let base = 0;
let resized: (() => void)[] = [];
let month: () => Promise<object>;
let ideas: () => Promise<object>;
let review: () => Promise<object>;
const urls = () => m.request.mock.calls.map((c) => String(c[0]));
const on = { onOpen: vi.fn(), onNewPost: vi.fn(), onAgents: vi.fn(), onOpenIdeas: vi.fn(), onClose: vi.fn(), onOtherMonth: vi.fn(), onClearFilters: vi.fn(), onShown: vi.fn() };
const NO_LINK = { day: null, show: null, own: false };
const ALL = ["content.create", "agents.run", "agents.read"];
const view = ({ perms = ALL, conns = CONNS, ...over }: Record<string, unknown> = {}, features = ["scout-ideas"]) => (
  <FeaturesProvider features={features as never}>
    <PreviewView
      base={`/p${base}`} filter={{}} me={null} month={{ y: 2026, m: 11 }} zones={{ brand: "UTC", viewer: "UTC" }} openId={null} onItems={() => {}} undated={[]} newPost={null} todayPress={0} canApprove={false} link={NO_LINK}
      onOpen={on.onOpen} onClearFilters={on.onClearFilters} onShown={on.onShown} onClose={on.onClose} onOtherMonth={on.onOtherMonth}
      planner={{ perms, conns, channels: conns && typeof conns === "object" ? channelStates(PILLS, conns as never) : null, onNewPost: on.onNewPost, onAgents: on.onAgents, onOpenIdeas: on.onOpenIdeas } as never}
      {...over}
    />
  </FeaturesProvider>
);
const settle = async () => { for (let n = 0; n < 4; n++) await act(async () => void (await vi.advanceTimersByTimeAsync(200))); };
const days = () => screen.getByRole("listbox", { name: "Days" });
const pick = async (d: number) => { fireEvent.click(within(days()).getAllByRole("option")[d - 1]!); await settle(); };
const planner = () => document.querySelector<HTMLElement>("[data-day-planner]");
const inside = () => within(planner()!);
const facts = () => planner()!.querySelector("header p")!.textContent;
const channelRows = () => within(inside().getByRole("list", { name: "Channels" })).getAllByRole("listitem").map((r) => r.textContent);
const planRows = () => within(inside().getByRole("list", { name: "Plan this day" })).getAllByRole("listitem");
const show = async (d: number, over = {}, features?: string[]) => { const r = render(view(over, features)); await settle(); await pick(d); return r; };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { resized.push(f); } observe() {} unobserve() {} disconnect() {} });
  resized = [];
  base++;
  Object.values(on).forEach((f) => f.mockReset());
  month = async () => ({ items: POSTS });
  ideas = async () => ({ opportunities: [idea("held", { inWorkflow: true }), idea("i1"), idea("i2"), idea("i3"), idea("i4")], total: 5, nextCursor: null });
  review = async () => ({ opportunities: [idea("n1", { status: "NEW" })], total: 1, nextCursor: null });
  m.request.mockImplementation(async (url: string) => {
    if (url.includes("content?from=")) return month();
    if (url.endsWith("/plan")) return START;
    if (url.includes("/opportunities")) return url.includes("status=shortlisted") ? ideas() : review();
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
    fireEvent.click(inside().getByRole("button", { name: "Create a post" }));
    fireEvent.click(inside().getByRole("button", { name: "Generate content with agents" }));
    fireEvent.click(inside().getByRole("button", { name: "Explore shortlisted ideas" }));
    expect(on.onNewPost).toHaveBeenCalledWith("2026-12-17");
    expect(on.onAgents).toHaveBeenCalledWith("2026-12-17");
    expect(on.onOpenIdeas).toHaveBeenCalled();
    await pick(15); // today: the agents start tomorrow at the earliest
    expect(inside().getByText("Today")).toBeTruthy();
    expect(inside().queryByRole("button", { name: /Generate/ })).toBeNull();
  });

  it("offers nothing to schedule once it is over, or to someone who may not", async () => {
    month = async () => ({ items: [...POSTS, post("early", "2026-12-09T09:00:00.000Z", { status: "PUBLISHED" })] });
    await show(10);
    expect(inside().getByText(/This day is over/)).toBeTruthy();
    for (const name of [/Create a post/, /Generate/, /Repurpose/, /^Plan/, /Set date/]) expect(inside().queryByRole("button", { name })).toBeNull();
    expect(within(inside().getByRole("list", { name: "Published and missed up to this day" })).getByRole("button", { name: "Open post: Post early" })).toBeTruthy();
    fireEvent.click(inside().getByRole("button", { name: /^Go to/ }));
    expect(planner()).toBeNull();
    cleanup();
    base++;
    await show(17, { perms: [], planner: { perms: [], conns: "hidden" }, undated: [post("u", null)] });
    expect(inside().getByRole("button", { name: "Open post: Post u" })).toBeTruthy();
    expect(inside().queryByRole("button", { name: /Create|Generate|Repurpose|^Plan|Set date|Explore|Shortlist/ })).toBeNull();
    expect(inside().queryByRole("list", { name: "Channels" })).toBeNull();
    expect(inside().getByText(/Your role doesn.t show which accounts are connected/)).toBeTruthy();
    expect(facts()).not.toContain("connected");
  });

  it("says each fact once, and every channel of the pills with its account and what is planned", async () => {
    month = async () => ({ items: [...POSTS, post("next", "2026-12-22T09:00:00.000Z")] });
    await show(17);
    expect(facts()).toBe("No posts scheduled·5 shortlisted ideas·1 to review·2 of 7 channels connected");
    // First what needs someone (planned without an account, a login to renew), then nothing planned, then the rest.
    const rows = channelRows();
    expect(rows).toHaveLength(7);
    expect(rows.slice(0, 2)).toEqual([expect.stringMatching(/^FacebookNot connected1 planned, next 16 Dec/), expect.stringMatching(/^PinterestNeeds reconnectNothing planned/)]);
    expect(rows.at(-1)).toMatch(/^X.*2 planned, next 16 Dec/);
    fireEvent.click(inside().getByRole("button", { name: "Plan LinkedIn" }));
    expect(on.onNewPost).toHaveBeenCalledWith("2026-12-17", "LINKEDIN_POST");
    // On to the next planned day, focus with it.
    const next = inside().getByRole("button", { name: /^Go to .*22/ });
    next.focus();
    fireEvent.click(next);
    await settle();
    expect(planner()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Post preview" }));
  });

  it("asks for the other month when the next planned post is in one", async () => {
    month = async () => ({ items: [] });
    await show(31, { list: [post("jan", "2027-01-04T09:00:00.000Z")] });
    fireEvent.click(inside().getByRole("button", { name: /^Go to .*4/ }));
    expect(on.onOtherMonth).toHaveBeenCalledWith("2027-01-04");
  });

  it("claims no free days from a month that was cut", async () => {
    month = async () => ({ items: POSTS, truncated: true });
    await show(17);
    expect(inside().queryByText(/Nothing planned this month|No posts scheduled/)).toBeNull();
    expect(inside().getByRole("status").textContent).toBe("Not all posts of this month are loaded");
    expect(within(days()).getAllByRole("option")[16]!.textContent).toContain("not all posts loaded");
    // Before the last day read, a day is known.
    await pick(15);
    expect(inside().getByRole("status").textContent).toBe("No posts scheduled");
  });

  it("a month without posts opens on today, else on its 1st", async () => {
    month = async () => ({ items: [] });
    const { rerender } = render(view());
    await settle();
    expect(inside().getByText("No posts scheduled")).toBeTruthy();
    expect(on.onShown).toHaveBeenLastCalledWith({ day: "2026-12-15", show: null });
    rerender(view({ month: { y: 2027, m: 1 } }));
    await settle();
    expect(on.onShown).toHaveBeenLastCalledWith({ day: "2027-02-01", show: null });
  });
});

describe("what waits for a day", () => {
  it("shortlisted ideas first, a held one after them without a button, then the new ones; Plan post starts on the day", async () => {
    await show(17);
    fireEvent.click(inside().getByRole("radio", { name: "Ideas (6)" }));
    expect(planRows().map((r) => /Idea (\w+?)(Shortlisted|New idea)/.exec(r.textContent!)![1])).toEqual(["i1", "i2", "i3", "i4", "held", "n1"]);
    expect(planRows()[4]!.textContent).toContain("Waiting in a workflow");
    expect(inside().queryByRole("button", { name: "Plan post: Idea held" })).toBeNull();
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
    expect(inside().getByText(/Couldn.t load the ideas/)).toBeTruthy();
    expect(inside().getByRole("button", { name: "Set date: Post u" })).toBeTruthy();
    expect(facts()).toBe("No posts scheduled·1 to review·2 of 7 channels connected");
  });

  it("no ideas with their flag off", async () => {
    await show(17, {}, []);
    expect(inside().queryByText(/shortlisted|to review/i)).toBeNull();
    expect(urls().some((u) => u.includes("/opportunities"))).toBe(false);
  });

  it("drafts: their status, opening one, and Set date starting on the day, also with the ideas' flag off", async () => {
    await show(17, { undated: [post("u", null, { status: "APPROVED" }), post("r", null, { status: "REJECTED" })] }, []);
    fireEvent.click(inside().getByRole("radio", { name: "Drafts (1)" }));
    expect(planRows()).toHaveLength(1);
    const row = planRows()[0]!;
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
    fireEvent.click(inside().getByRole("button", { name: "Repurpose content" }));
    expect(document.activeElement).toBe(inside().getByRole("heading", { name: "Plan this day" }));
    expect(planRows().map((r) => r.textContent)).toEqual([expect.stringContaining("Post out"), expect.stringContaining("Post a"), expect.stringContaining("Post b")]);
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    expect(inside().getByText(/without a date yet, approved on its own/)).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
    m.request.mockImplementationOnce(async () => ({ id: "copy", repeated: false }));
    fireEvent.click(screen.getByRole("button", { name: "Add Threads" }));
    await settle();
    const sent = m.request.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "POST")!;
    expect(sent[0]).toBe(`/p${base}/content/out`);
    expect(JSON.parse(String((sent[1] as RequestInit).body))).toMatchObject({ action: "addChannel", tick: "threads" });
    expect(inside().getByText(/It is under Drafts/)).toBeTruthy();
    fireEvent.click(inside().getByRole("button", { name: "Open it" }));
    expect(on.onOpen).toHaveBeenCalledWith("copy");
    fireEvent.click(inside().getByRole("button", { name: "Put it on this day" }));
    await settle();
    expect((within(screen.getByRole("dialog")).getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-17");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await settle();
    expect(m.request.mock.calls.some((c) => c[0] === `/p${base}/content/copy` && String((c[1] as RequestInit | undefined)?.body).includes("2026-12-17T10:00"))).toBe(true);
    expect(document.activeElement).toBe(inside().getByRole("heading", { name: "Plan this day" }));
  });
});

describe("a new idea", () => {
  it("is shortlisted in place, and comes back with the reason when that fails", async () => {
    await show(17);
    const usual = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (url: string, init?: RequestInit) => { if (init?.method === "PATCH") throw new Error("down"); return usual(url); });
    fireEvent.click(inside().getByRole("button", { name: "Shortlist: Idea n1" }));
    await settle();
    expect(m.request.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "PATCH")).toEqual([`/p${base}/opportunities/n1`, expect.objectContaining({ body: JSON.stringify({ action: "shortlist" }) })]);
    expect(inside().getByRole("button", { name: "Shortlist: Idea n1" })).toBeTruthy();
  });
});

describe("the ideas on screen", () => {
  // As the server lists them: 20 a page, a shortlisted one after the other shortlisted ones.
  let all: { id: string; status: string }[];
  const page = (status: string, url: string) => {
    const of = all.filter((o) => (o.status === "SHORTLISTED") === (status === "shortlisted"));
    const at = Number(/cursor=(\d+)/.exec(url)?.[1] ?? 0), n = Number(/limit=(\d+)/.exec(url)?.[1] ?? 20);
    return { opportunities: of.slice(at, at + n), total: of.length, nextCursor: at + n < of.length ? String(at + n) : null };
  };
  let patch: () => Promise<object>;
  const serve = (short: number, fresh: number) => {
    all = [...Array.from({ length: fresh }, (_, n) => idea(`n${n + 1}`, { status: "NEW" })), ...Array.from({ length: short }, (_, n) => idea(`s${n + 1}`))];
    patch = async () => ({});
    const usual = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        const id = url.split("/").at(-1)!;
        await patch();
        const o = all.find((x) => x.id === id)!;
        all = [...all.filter((x) => x !== o), { ...o, status: "SHORTLISTED" }];
        return {};
      }
      return url.includes("/opportunities?") ? page(/status=(\w+)/.exec(url)![1]!, url) : usual(url, init);
    });
  };
  const names = () => planRows().map((r) => /Idea (\w+?)(Shortlisted|New idea)/.exec(r.textContent!)?.slice(1, 3).join(" ") ?? `${r.querySelector("[data-open-post]")!.textContent}`);
  const ids = () => names().map((n) => n.replace(/ (Shortlisted|New idea)$/, ""));
  const more = async () => { fireEvent.click(inside().getByRole("button", { name: "Show more" })); await settle(); };
  const read = async () => { for (let n = 0; n < 3; n++) await settle(); };

  it.each([3, 20, 25])("one just shortlisted keeps its row, marked, with %s shortlisted already; the next day opens the list afresh", async (short) => {
    serve(short, 30);
    await show(17);
    while (!ids().includes("n2")) await more();
    const before = ids();
    fireEvent.click(inside().getByRole("button", { name: "Shortlist: Idea n2" }));
    expect(names()).toContain("n2 Shortlisted");
    await read();
    expect(ids()).toEqual(before);
    expect(names()).toContain("n2 Shortlisted");
    expect(inside().getByRole("button", { name: "Plan post: Idea n2" })).toBeTruthy();
    expect(document.activeElement).toBe(inside().getByRole("button", { name: "Shortlist: Idea n3" }));
    // Every row that was there stays where it was, to the last page, each idea once.
    while (inside().queryByRole("button", { name: "Show more" })) {
      const had = ids();
      await more();
      expect(ids().slice(0, had.length)).toEqual(had);
      if (ids().length === had.length) break;
    }
    expect(new Set(ids()).size).toBe(ids().length);
    expect(ids().filter((i) => /^[ns]\d/.test(i))).toHaveLength(short + 30);
    await pick(18);
    // Now among the shortlisted ones, on their first page only while there is room.
    expect(ids().indexOf("n2")).toBe(short < 20 ? short : -1);
    expect(ids()).toHaveLength(10);
  });

  it("a page read again meanwhile moves nothing on screen", async () => {
    serve(3, 45);
    await show(17);
    await more();
    await more();
    const before = ids();
    all = [idea("top", { status: "NEW" }), ...all.slice(0, 15).reverse(), ...all.slice(15)];
    await act(async () => void (await vi.advanceTimersByTimeAsync(30_000)));
    await read();
    expect(ids().filter((i) => before.includes(i))).toEqual(before.filter((i) => ids().includes(i)));
    expect(ids().slice(0, 5)).toEqual(before.slice(0, 5));
    expect(new Set(ids()).size).toBe(ids().length);
  });

  it("the only one of its kind stays too, and one that fails goes back to New idea in its place", async () => {
    serve(0, 1);
    await show(17, { undated: [post("u", null)] });
    fireEvent.click(inside().getByRole("radio", { name: "Ideas (1)" }));
    let fail: (e: Error) => void = () => {};
    patch = () => new Promise((_, no) => (fail = no));
    fireEvent.click(inside().getByRole("button", { name: "Shortlist: Idea n1" }));
    await settle();
    expect(names()).toEqual(["n1 Shortlisted"]);
    await act(async () => fail(new Error("down")));
    await read();
    expect(names()).toEqual(["n1 New idea"]);
    patch = async () => ({});
    fireEvent.click(inside().getByRole("button", { name: "Shortlist: Idea n1" }));
    await read();
    expect(names()).toEqual(["n1 Shortlisted"]);
    expect(inside().getByRole("radio", { name: "Ideas (1)" })).toBeTruthy();
  });
});

describe("a day that is over", () => {
  const LATE = post("late", "2026-12-14T07:00:00.000Z", { status: "APPROVED" });
  const OUT9 = post("out", "2026-12-09T09:00:00.000Z", { status: "PUBLISHED" });
  const LATE9 = post("late", "2026-12-09T07:00:00.000Z", { status: "APPROVED" });
  const dialog = () => within(screen.getByRole("dialog"));
  const field = (label: string | RegExp) => dialog().getByLabelText(label) as HTMLInputElement;
  const save = () => dialog().getByRole("button", { name: "Save" }) as HTMLButtonElement;
  const saved = () => m.request.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "POST").map((c) => JSON.parse(String((c[1] as RequestInit).body)).scheduledFor);
  const newDate = async () => {
    month = async () => ({ items: [OUT9, LATE9] });
    await show(10);
    fireEvent.click(inside().getByRole("button", { name: "Move to a new date: Post late" }));
    await settle();
  };
  it("lists what was missed, and gives it a new date in a window that stays", async () => {
    month = async () => ({ items: [OUT9, LATE9] });
    await show(10);
    const rows = within(inside().getByRole("list", { name: "Published and missed up to this day" })).getAllByRole("listitem").map((r) => r.textContent);
    expect(rows).toEqual([expect.stringMatching(/^Post out.*Published/), expect.stringMatching(/^Post late.*Missed/)]);
    fireEvent.click(inside().getByRole("button", { name: "Move to a new date: Post late" }));
    await settle();
    // No date is suggested; the post keeps its own time.
    expect((within(screen.getByRole("dialog")).getByLabelText("Date") as HTMLInputElement).value).toBe("");
    expect((within(screen.getByRole("dialog")).getByLabelText(/^Time/) as HTMLInputElement).value).toBe("07:00");
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Date"), { target: { value: "2026-12-20" } });
    month = async () => ({ items: [OUT9] });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await settle();
    expect(document.activeElement).toBe(inside().getByRole("heading", { name: "Published and missed up to this day" }));
    expect(m.request.mock.calls.some((c) => c[0] === `/p${base}/content/late` && String((c[1] as RequestInit | undefined)?.body).includes("2026-12-20T07:00"))).toBe(true);
  });
  it("lists only what was published or missed up to that day", async () => {
    month = async () => ({ items: [OUT9, post("same", "2026-12-10T07:00:00.000Z", { status: "REJECTED" }), post("after", "2026-12-11T07:00:00.000Z", { status: "PUBLISHED" }), ...POSTS.slice(0, 2)] });
    await show(12);
    expect(inside().getAllByRole("button", { name: /^Open post: Post (out|after)$/ }).map((b) => b.textContent)).toEqual(["Post after", "Post out"]);
    await pick(10);
    expect(inside().queryByRole("button", { name: "Open post: Post after" })).toBeNull();
    await pick(5);
    expect(inside().getByText("No published or missed posts in the weeks up to this day.")).toBeTruthy();
  });
  it("asks for the next date: names the one that passed, saves nothing without a date, and closes without a question", async () => {
    await newDate();
    expect(dialog().getByText(/^Its date, .*9.*07:00.*, has passed\. Pick the next date\.$/)).toBeTruthy();
    expect(save().disabled).toBe(true);
    expect(dialog().queryByRole("button", { name: "Clear date" })).toBeNull();
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    fireEvent.click(dialog().getByRole("button", { name: "Cancel" }));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ask).not.toHaveBeenCalled();
    expect(saved()).toEqual([]);
  });
  it("keeps the post's time in the brand's zone", async () => {
    const usual = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (url: string, init?: RequestInit) => (url.includes("time-zone") ? { timeZone: "Asia/Kolkata", timeZoneSet: true } : usual(url, init)));
    await newDate();
    expect(field(/^Time/).value).toBe("12:30");
    fireEvent.change(field("Date"), { target: { value: "2026-12-20" } });
    fireEvent.click(save());
    await settle();
    expect(saved()).toEqual(["2026-12-20T07:00:00.000Z"]);
  });
  it("refuses a time that has passed: said once as a popup and beside the field, not while typing", async () => {
    clearToasts();
    await newDate();
    expect(field("Date").min).toBe("2026-12-15");
    // Today is picked with the kept 07:00; it is 09:00.
    fireEvent.pointerDown(field("Date"));
    fireEvent.change(field("Date"), { target: { value: "2026-12-15" } });
    const said = "That time has passed. Pick a time from now on.";
    expect(currentToasts().map((t) => t.title)).toEqual([said]);
    expect(dialog().getByRole("alert").textContent).toBe(said);
    expect(field(/^Time/).getAttribute("aria-describedby")).toBe(dialog().getByRole("alert").id);
    expect(save().disabled).toBe(true);
    fireEvent.submit(save().closest("form")!);
    fireEvent.blur(field("Date"));
    expect(currentToasts()).toHaveLength(1);
    // Typed: only once the field is left.
    fireEvent.keyDown(field(/^Time/), { key: "8" });
    fireEvent.change(field(/^Time/), { target: { value: "08:30" } });
    expect(currentToasts()).toHaveLength(1);
    fireEvent.blur(field(/^Time/));
    expect(currentToasts()).toHaveLength(2);
    fireEvent.change(field(/^Time/), { target: { value: "18:30" } });
    expect(dialog().queryByRole("alert")).toBeNull();
    fireEvent.click(save());
    await settle();
    expect(saved()).toEqual(["2026-12-15T18:30:00.000Z"]);
  });
  it("takes no date before the post is read, and shows no time as its own until then", async () => {
    const usual = m.request.getMockImplementation()!;
    let read: () => void = () => {};
    m.request.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/content/late") && !init) await new Promise<void>((ok) => (read = ok));
      return usual(url, init);
    });
    await newDate();
    expect([field("Date").disabled, field(/^Time/).disabled, field(/^Time/).value]).toEqual([true, true, ""]);
    expect(dialog().getByText("Loading the post’s date…")).toBeTruthy();
    expect(dialog().getByRole("button", { name: "Cancel" })).toBe(document.activeElement);
    await act(async () => read());
    await settle();
    expect([field("Date").disabled, field(/^Time/).disabled, field(/^Time/).value]).toEqual([false, false, "07:00"]);
    expect(dialog().queryByText(/^Loading/)).toBeNull();
    expect(document.activeElement).toBe(field("Date"));
  });
  it("a new popup takes the place of the one before", async () => {
    clearToasts();
    await newDate();
    fireEvent.change(field("Date"), { target: { value: "2026-12-15" } });
    for (const time of ["08:30", "00:10"]) {
      fireEvent.keyDown(field(/^Time/), { key: "0" });
      fireEvent.change(field(/^Time/), { target: { value: time } });
      const [before] = currentToasts();
      fireEvent.blur(field(/^Time/));
      expect(currentToasts()).toHaveLength(1);
      expect(currentToasts()[0]!.id).not.toBe(before!.id);
    }
  });
  it("Retry after a failed read: apart from the label under it, and the focus goes on to the date", async () => {
    const usual = m.request.getMockImplementation()!;
    let down = true;
    m.request.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/content/late") && !init && down) throw new Error("down");
      return usual(url, init);
    });
    await newDate();
    const retry = () => dialog().getByRole("button", { name: "Retry" });
    expect(retry().closest("p")!.className).toContain("mb-3");
    // Still down: the focus stays on Retry.
    retry().focus();
    fireEvent.click(retry());
    await settle();
    expect(document.activeElement).toBe(retry());
    down = false;
    fireEvent.click(retry());
    await settle();
    expect(dialog().queryByRole("button", { name: "Retry" })).toBeNull();
    expect(document.activeElement).toBe(field("Date"));
  });
  it("calls a day before today a day that has passed", async () => {
    clearToasts();
    await newDate();
    fireEvent.keyDown(field("Date"), { key: "4" });
    fireEvent.change(field("Date"), { target: { value: "2026-12-14" } });
    fireEvent.blur(field("Date"));
    const said = "That day has passed. Pick a day from today on.";
    expect(dialog().getByRole("alert").textContent).toBe(said);
    expect(currentToasts().map((t) => t.title)).toEqual([said]);
  });
  it("pressing the popup leaves the window and its focus alone; pressing outside brings up no popup", async () => {
    clearToasts();
    render(<Toaster />);
    await newDate();
    const answer = vi.fn(() => false);
    vi.stubGlobal("confirm", answer);
    field("Date").focus();
    fireEvent.change(field("Date"), { target: { value: "2026-12-15" } });
    // As a browser does it: the press takes the focus to what was pressed, or to nothing, then clicks.
    const press = async (el: Element) => {
      fireEvent.pointerDown(el, { button: 0, pointerType: "mouse" });
      (document.activeElement as HTMLElement).blur();
      fireEvent.pointerUp(el, { button: 0, pointerType: "mouse" });
      fireEvent.click(el);
      await settle();
    };
    await press(document.querySelector("[data-toast] span")!);
    expect(answer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("Date"));
    await press(document.querySelector("[data-toast] button")!);
    expect(currentToasts()).toEqual([]);
    expect(answer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("Date"));
    field(/^Time/).focus();
    fireEvent.keyDown(field(/^Time/), { key: "8" });
    fireEvent.change(field(/^Time/), { target: { value: "08:15" } });
    await press(document.body);
    expect(answer).toHaveBeenCalled();
    expect(currentToasts()).toEqual([]);
  });
  it("checks the time again when it is saved", async () => {
    clearToasts();
    await newDate();
    fireEvent.change(field("Date"), { target: { value: "2026-12-15" } });
    fireEvent.change(field(/^Time/), { target: { value: "09:30" } });
    expect(save().disabled).toBe(false);
    clearToasts();
    vi.setSystemTime(new Date("2026-12-15T09:31:00Z"));
    fireEvent.click(save());
    await settle();
    expect(saved()).toEqual([]);
    expect(currentToasts()).toHaveLength(1);
    expect(dialog().getByRole("alert")).toBeTruthy();
    expect(save().disabled).toBe(true);
  });
  it("focus goes to what replaces the open post once it has a new date", async () => {
    month = async () => ({ items: [LATE] });
    await show(14);
    fireEvent.click(screen.getAllByRole("button", { name: "New date" })[0]!);
    await settle();
    expect(field("Date").value).toBe("");
    fireEvent.change(field("Date"), { target: { value: "2026-12-20" } });
    month = async () => ({ items: [{ ...LATE, scheduledFor: "2026-12-20T07:00:00.000Z" }] });
    fireEvent.click(save());
    await settle();
    expect(screen.queryByRole("button", { name: "New date" })).toBeNull();
    expect(document.activeElement).toBe(planner());
  });
  it("focus goes to the next post when the day has more", async () => {
    month = async () => ({ items: [LATE, POSTS[2]!] });
    await show(14, { link: { day: "2026-12-14", show: "late", own: false } });
    fireEvent.click(screen.getAllByRole("button", { name: "New date" })[0]!);
    await settle();
    fireEvent.change(field("Date"), { target: { value: "2026-12-20" } });
    month = async () => ({ items: [POSTS[2]!] });
    fireEvent.click(save());
    await settle();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Post preview" }));
  });
  it("with posts says what became of them, and offers the missed one a new date but no new post", async () => {
    month = async () => ({ items: [LATE] });
    await show(14);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toContain("1 missed");
    expect(screen.getAllByRole("button", { name: "New date" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Add a post" })).toBeNull();
  });
});

describe("today with posts", () => {
  it("keeps them in view, and has the rest of the workspace under them", async () => {
    month = async () => ({ items: [...POSTS, post("now", "2026-12-15T18:00:00.000Z")] });
    render(view({ link: { day: "2026-12-15", show: null, own: false } }));
    await settle();
    expect(screen.getByRole("region", { name: "Post preview" })).toBeTruthy();
    expect(inside().getByRole("heading", { name: "More for today" })).toBeTruthy();
    expect(facts()).toBe("5 shortlisted ideas·1 to review·2 of 7 channels connected");
    expect(planner()!.querySelector("[data-own]")).toBeNull(); // the toolbar keeps its New post
    expect(inside().queryByRole("button", { name: /Generate/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More for today" }));
    expect(document.activeElement).toBe(planner());
    await pick(16);
    expect(planner()).toBeNull();
  });
});

describe("text typed under More for today", () => {
  const NOW = post("now", "2026-12-15T23:30:00.000Z");
  it.each(["the hour runs out", "the day's last post goes"])("stays when %s", async (why) => {
    month = async () => ({ items: [...POSTS, NOW] });
    if (why === "the hour runs out") vi.setSystemTime(new Date("2026-12-15T22:59:30Z"));
    render(view({ link: { day: "2026-12-15", show: null, own: false } }));
    await settle();
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
    const text = () => within(screen.getByRole("dialog")).getAllByRole("textbox")[0] as HTMLTextAreaElement;
    fireEvent.change(text(), { target: { value: "My own words" } });
    month = async () => ({ items: why === "the hour runs out" ? [...POSTS, { ...NOW, title: "Read again" }] : POSTS });
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(text().value).toBe("My own words");
  });
});

describe("a window closed after the hour ran out", () => {
  it("under today's posts gives focus to the post, what it was opened from being gone", async () => {
    month = async () => ({ items: [post("now", "2026-12-15T23:30:00.000Z")] });
    vi.setSystemTime(new Date("2026-12-15T22:59:30Z"));
    render(view({ link: { day: "2026-12-15", show: null, own: false }, list: [post("u", null)], undated: [post("u", null)] }));
    await settle();
    fireEvent.click(inside().getByRole("button", { name: "Set date: Post u" }));
    await settle();
    month = async () => ({ items: [post("now", "2026-12-15T23:30:00.000Z", { title: "Read again" })] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await settle();
    expect(planner()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Post preview" }));
  });
});

describe("midnight", () => {
  const typeCopy = async () => {
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
    fireEvent.change(text(), { target: { value: "My own words" } });
  };
  const text = () => within(screen.getByRole("dialog")).getAllByRole("textbox")[0] as HTMLTextAreaElement;
  it("keeps the window open over today's workspace and what is typed in it; the day is over once it closes", async () => {
    vi.setSystemTime(new Date("2026-12-15T22:30:00Z"));
    await show(15);
    await typeCopy();
    vi.setSystemTime(new Date("2026-12-15T23:59:30Z"));
    month = async () => ({ items: [...POSTS, post("new", "2026-12-20T08:00:00.000Z")] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(text().value).toBe("My own words");
    vi.stubGlobal("confirm", () => true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("a window of a past day stays open too, and a past day picked while a post is being copied shows no planning", async () => {
    month = async () => ({ items: [post("late", "2026-12-09T07:00:00.000Z", { status: "APPROVED" }), POSTS[2]] });
    await show(10);
    fireEvent.click(inside().getByRole("button", { name: "Move to a new date: Post late" }));
    await settle();
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await settle();
    await pick(17);
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" }); // the menu; the row stays open
    await settle();
    await pick(10);
    expect(inside().getByText(/This day is over/)).toBeTruthy();
    expect(inside().queryByRole("heading", { name: "Plan this day" })).toBeNull();
  });
});

describe("Show more", () => {
  it("adds rows under those on screen, whatever is read next", async () => {
    const many = (from: number, n: number, over = {}) => Array.from({ length: n }, (_, i) => idea(`s${from + i}`, over));
    const held = [idea("s0", { inWorkflow: true }), ...many(1, 19)];
    ideas = async () => ({ opportunities: held, total: 25, nextCursor: "c1" });
    review = async () => ({ opportunities: Array.from({ length: 20 }, (_, i) => idea(`n${i}`, { status: "NEW" })), total: 22, nextCursor: "c2" });
    const usual = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (url: string, init?: RequestInit) =>
      url.includes("cursor=c1") ? { opportunities: many(20, 5), total: 25, nextCursor: null }
      : url.includes("cursor=c2") ? { opportunities: [idea("n20", { status: "NEW" }), idea("n21", { status: "NEW" })], total: 22, nextCursor: null }
      : usual(url, init));
    month = async () => ({ items: [...POSTS.slice(0, 1), POSTS[2]] });
    await show(17, { list: [post("u", null), post("a", "2026-12-16T08:00:00.000Z")], undated: [post("u", null)] });
    const titles = () => planRows().map((r) => r.querySelector("p, button")!.textContent);
    let was = titles();
    for (let n = 0; n < 12 && inside().queryByRole("button", { name: "Show more" }); n++) {
      fireEvent.click(inside().getByRole("button", { name: "Show more" }));
      await settle();
      expect(titles().slice(0, was.length)).toEqual(was);
      was = titles();
    }
    expect(was).toHaveLength(new Set(was).size);
    expect(was).toEqual(expect.arrayContaining(["Idea s0", "Idea s24", "Post u", "Idea n21", "Post out", "Post a"]));
  });
});

describe("a newly shortlisted idea", () => {
  const row = (id: string, status: string) => idea(id, { status });
  it.each([20, 25])("hides nothing under it, with %i shortlisted ideas all on screen", async (n) => {
    let chosen = Array.from({ length: n }, (_, i) => row(`s${i}`, "SHORTLISTED"));
    let fresh = Array.from({ length: 5 }, (_, i) => row(`n${i}`, "NEW"));
    const page = (rows: object[], url: string) => {
      const q = new URL(url, "http://x").searchParams;
      const from = Number(q.get("cursor") ?? 0), to = from + Number(q.get("limit"));
      return { opportunities: rows.slice(from, to), total: rows.length, nextCursor: to < rows.length ? String(to) : null };
    };
    const usual = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        const id = url.split("/").pop()!;
        fresh = fresh.filter((o) => o.id !== id);
        chosen = [row(id, "SHORTLISTED"), ...chosen];
        return {};
      }
      return url.includes("/opportunities?") && !url.includes("limit=1&") ? page(url.includes("status=shortlisted") ? chosen : fresh, url) : usual(url, init);
    });
    await show(17, { list: [post("u", null)], undated: [post("u", null)] });
    for (let i = 0; i < 8 && inside().queryByRole("button", { name: "Show more" }); i++) {
      fireEvent.click(inside().getByRole("button", { name: "Show more" }));
      await settle();
    }
    const titles = () => planRows().map((r) => r.querySelector("p, button")!.textContent!);
    const was = titles();
    expect(was).toHaveLength(n + 5 + 4); // the ideas, the draft and three posts to copy
    fireEvent.click(inside().getByRole("button", { name: "Shortlist: Idea n0" }));
    for (let i = 0; i < 5; i++) await settle();
    // At most the one idea the first page pushed out waits for Show more.
    expect(was.filter((t) => !titles().includes(t)).length).toBeLessThanOrEqual(1);
    expect(titles()).toEqual(expect.arrayContaining(["Post u", "Post out", "Idea n1", "Idea n4"]));
    expect(document.activeElement).toBe(inside().getByRole("button", { name: "Shortlist: Idea n1" }));
  });
});

it.each([["INSTAGRAM_POST", "Instagram posts"], ["INSTAGRAM_CAROUSEL", "Instagram carousels"], ["FACEBOOK_REEL", "Facebook Reels"], ["INSTAGRAM_STORY", "Instagram stories"], ["facebook", "Facebook posts"], ["PINTEREST_PIN", "Pinterest posts"]])("a day free of %s says so in words", async (channel, words) => {
  await show(17, { filter: { channel } });
  expect(inside().getByText(`No ${words} scheduled`)).toBeTruthy();
});

describe("the filters", () => {
  it("one product: the workspace for it, its ideas alone, and the way back", async () => {
    month = async () => ({ items: [] });
    const product = { id: "p1", title: "Oak table", imageUrl: null, sku: null };
    await show(17, { filter: { product: ["p1"] }, planner: { perms: ALL, conns: CONNS, channels: null, product, onNewPost: on.onNewPost } });
    expect(inside().getByText(/Showing Oak table only/)).toBeTruthy();
    const lists = urls().filter((u) => u.includes("/opportunities") && u.includes("limit=20"));
    expect(lists).toHaveLength(2);
    expect(lists.every((u) => u.includes("product=p1"))).toBe(true);
    fireEvent.click(inside().getByRole("button", { name: "Show everything" }));
    expect(on.onClearFilters).toHaveBeenCalled();
  });

  it("a channel applies to all of it, and says so", async () => {
    await show(17, { filter: { channel: "instagram" }, list: [post("ig", null, { channel: "INSTAGRAM_POST" }), post("x", null)] });
    expect(inside().getByText("No Instagram posts scheduled")).toBeTruthy();
    expect(inside().getByText(/Showing Instagram only/)).toBeTruthy();
    expect(inside().getByRole("button", { name: "Open post: Post ig" })).toBeTruthy();
    expect(inside().queryByRole("button", { name: "Open post: Post x" })).toBeNull();
    expect(urls().some((u) => u.includes("status=shortlisted&platforms=instagram"))).toBe(true);
    expect(channelRows()).toHaveLength(1);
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

describe("the day stays", () => {
  it("while a draft opened from it is open, in the view and the address", async () => {
    const undated = [post("u", null)];
    const { rerender } = await show(17, { undated });
    rerender(view({ undated, openId: "u" }));
    await settle();
    expect(planner()).toBeNull();
    expect(on.onShown).toHaveBeenLastCalledWith({ day: "2026-12-17", show: null });
    rerender(view({ undated }));
    await settle();
    expect(inside().getByRole("heading", { level: 3 }).textContent).toContain("17");
  });

  it("when Forward goes from an open post to it, the post closing a moment later", async () => {
    const { rerender } = render(view({ openId: "a", link: { day: "2026-12-16", show: "a", own: false } }));
    await settle();
    const link = { day: "2026-12-17", show: null, own: false };
    rerender(view({ openId: "a", link }));
    rerender(view({ link }));
    await settle();
    expect(inside().getByRole("heading", { level: 3 }).textContent).toContain("17");
  });
});

describe("what is typed stays when the calendar updates", () => {
  const land = async (items: object[]) => { month = async () => ({ items }); await act(async () => void (await vi.advanceTimersByTimeAsync(20_000))); };

  it("in Add channel: a post lands on the day and the copied one is rejected", async () => {
    await show(17);
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
    const text = () => within(screen.getByRole("dialog")).getAllByRole("textbox")[0] as HTMLTextAreaElement;
    fireEvent.change(text(), { target: { value: "My own words" } });
    await land([...POSTS.slice(0, 2), { ...POSTS[2]!, status: "REJECTED" }, post("new", "2026-12-17T08:00:00.000Z")]);
    expect(text().value).toBe("My own words");
  });

  it("in Set date: other drafts push the row out, and the day fills", async () => {
    const { rerender } = await show(17, { undated: [post("u", null)] });
    fireEvent.click(inside().getByRole("button", { name: "Set date: Post u" }));
    await settle();
    const date = () => within(screen.getByRole("dialog")).getByLabelText("Date") as HTMLInputElement;
    fireEvent.change(date(), { target: { value: "2026-12-19" } });
    rerender(view({ undated: ["1", "2", "3", "4", "5"].map((id) => post(id, null, { status: "APPROVED" })) }));
    await land([...POSTS, post("new", "2026-12-17T08:00:00.000Z")]);
    expect(date().value).toBe("2026-12-19");
  });
});

describe("keyboard focus", () => {
  it("goes to the day's post when planning an idea puts one there", async () => {
    await show(17);
    const row = inside().getByRole("button", { name: "Plan post: Idea i1" });
    row.focus();
    fireEvent.click(row);
    await settle();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Next" }));
    await settle();
    month = async () => ({ items: [...POSTS, post("new", "2026-12-17T10:00:00.000Z")] });
    const usual = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (url: string, init?: RequestInit) => (init?.method === "POST" ? { posts: [{ id: "new", channel: "X_POST", scheduledFor: "2026-12-17T10:00:00.000Z" }] } : usual(url)));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add to calendar" }));
    await settle();
    expect(planner()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Post preview" }));
  });

  it("goes to the day's post when a draft gets the day", async () => {
    await show(17, { undated: [post("u", null)] });
    const set = inside().getByRole("button", { name: "Set date: Post u" });
    set.focus();
    fireEvent.click(set);
    await settle();
    month = async () => ({ items: [...POSTS, post("u", "2026-12-17T10:00:00.000Z")] });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await settle();
    expect(planner()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Post preview" }));
  });
});

describe("one count", () => {
  it("a rejected post isn't planned, but is named and can be opened", async () => {
    month = async () => ({ items: [...POSTS, post("no", "2026-12-17T08:00:00.000Z", { status: "REJECTED" }), post("no2", "2026-12-16T08:30:00.000Z", { status: "REJECTED" })] });
    const { rerender } = await show(17);
    expect(within(days()).getAllByRole("option")[16]!.textContent).toMatch(/0 posts, 1 rejected/);
    expect(inside().getByText("No posts scheduled")).toBeTruthy();
    fireEvent.click(inside().getByRole("button", { name: "Open post: Post no" }));
    expect(on.onOpen).toHaveBeenCalledWith("no");
    rerender(view({ openId: "no" }));
    await settle();
    expect(planner()).toBeNull();
    expect(screen.getByRole("option", { name: /Post no/ })).toBeTruthy();
    rerender(view());
    await settle();
    await pick(16);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toContain("2 awaiting approval, 1 rejected");
  });

  it("a reel only marked for Facebook is no Facebook post", async () => {
    month = async () => ({ items: [post("reel", "2026-12-16T08:00:00.000Z", { channel: "INSTAGRAM_REEL", brief: { alsoFacebook: true } })] });
    await show(17, { conns: { list: [conn("INSTAGRAM"), conn("META")], names: new Map() } });
    expect(channelRows()).toEqual(expect.arrayContaining([expect.stringMatching(/^InstagramConnected1 planned, next 16 Dec/), expect.stringMatching(/^FacebookConnectedNothing planned/)]));
  });
});

describe("what is offered", () => {
  it("no agents where they plan nothing", async () => {
    await show(17, { filter: { channel: "LINKEDIN_POST" } });
    expect(inside().queryByRole("button", { name: /Generate/ })).toBeNull();
    expect(inside().getByRole("button", { name: "Create a post" })).toBeTruthy();
  });

  it("another try for the channels, focus kept", async () => {
    const again = vi.fn();
    await show(17, { planner: { perms: ALL, conns: "failed", onRetryConns: again } });
    fireEvent.click(inside().getByRole("button", { name: "Try again" }));
    expect(again).toHaveBeenCalled();
    expect(document.activeElement).toBe(inside().getByRole("heading", { name: "Channels" }));
  });

  it("the next post waiting is under Next up, not among the day's actions", async () => {
    await show(17, { canApprove: true });
    expect(within(inside().getByRole("region", { name: "Next up" })).getByRole("button", { name: "Review the next one waiting" })).toBeTruthy();
    expect(inside().getAllByRole("button", { name: "Review the next one waiting" })).toHaveLength(1);
  });

  it("four drafts are all shown: hiding one isn't worth a button", async () => {
    await show(17, { undated: ["1", "2", "3", "4"].map((id) => post(id, null)) });
    fireEvent.click(inside().getByRole("radio", { name: "Drafts (4)" }));
    expect(inside().getAllByRole("button", { name: /^Set date/ })).toHaveLength(4);
    expect(inside().queryByRole("button", { name: "Show more" })).toBeNull();
  });
});

it("the picked day comes back into view when the room changes", async () => {
  await show(17);
  const option = within(days()).getAllByRole("option")[16]!;
  vi.spyOn(days(), "getBoundingClientRect").mockReturnValue({ top: 0, bottom: 100, left: 0, right: 100, height: 100, width: 100 } as DOMRect);
  vi.spyOn(option, "getBoundingClientRect").mockReturnValue({ top: 500, bottom: 532, height: 32, left: 0, right: 100, width: 100 } as DOMRect);
  resized.forEach((f) => f());
  expect(days().scrollTop).toBe(466);
});

describe("the last small ones", () => {
  it("a draft whose panel closes gives focus back to its row, or to the planner when it is gone", async () => {
    for (const left of [[post("u", null)], []]) {
      const undated = [post("u", null)];
      const { rerender } = await show(17, { undated });
      rerender(view({ undated, openId: "u" }));
      await settle();
      (document.activeElement as HTMLElement | null)?.blur();
      rerender(view({ undated: left }));
      await settle();
      expect(document.activeElement).toBe(left.length ? inside().getByRole("button", { name: "Open post: Post u" }) : planner());
      cleanup();
      base++;
    }
  });

  it("a post that lands under an open copy row can be opened from the header", async () => {
    await show(17);
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    month = async () => ({ items: [...POSTS, post("new", "2026-12-17T08:00:00.000Z")] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)));
    expect(planner()!.textContent).toContain("1 post scheduled");
    fireEvent.click(within(planner()!.querySelector("header")!).getByRole("button", { name: "Open post: Post new", hidden: true }));
    expect(on.onOpen).toHaveBeenCalledWith("new");
  });

  it("a post on another channel opens in place, not by a link that drops the day", async () => {
    const usual = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (url: string) => (url.endsWith("/content/out") ? { alsoOn: [{ id: "fb", title: "F", channel: "FACEBOOK_POST", status: "PUBLISHED", scheduledFor: "2026-12-14T09:00:00.000Z" }] } : usual(url)));
    await show(17);
    fireEvent.click(inside().getByRole("button", { name: "Copy to another channel: Post out" }));
    await settle();
    fireEvent.click(within(planner()!).getByRole("link", { name: /Facebook/, hidden: true }));
    expect(on.onOpen).toHaveBeenCalledWith("fb");
  });

  it("under the Facebook filter the day list and the channel say the same of a reel marked for it", async () => {
    month = async () => ({ items: [post("reel", "2026-12-16T08:00:00.000Z", { channel: "INSTAGRAM_REEL", brief: { alsoFacebook: true } })] });
    await show(17, { filter: { channel: "facebook" }, conns: { list: [conn("INSTAGRAM"), conn("META")], names: new Map() } });
    expect(within(days()).getAllByRole("option")[15]!.textContent).toContain("1 post");
    expect(channelRows()).toEqual([expect.stringMatching(/^FacebookConnected1 planned, next 16 Dec/)]);
  });

  it("No date says its rejected posts apart", async () => {
    const undated = [post("u", null), post("r", null, { status: "REJECTED" })];
    render(view({ undated }));
    await settle();
    expect(within(days()).getAllByRole("option").at(-1)!.textContent).toBe("No date · 1, 1 rejected");
    fireEvent.click(within(days()).getAllByRole("option").at(-1)!);
    await settle();
    expect(screen.getByRole("heading", { level: 3 }).textContent).toContain("1 post on 1 channel, 1 rejected");
  });

  it("a month opens on a planned day before one with only a rejected post", async () => {
    month = async () => ({ items: [post("no", "2026-12-16T08:00:00.000Z", { status: "REJECTED" }), post("yes", "2026-12-18T08:00:00.000Z")] });
    render(view());
    await settle();
    expect(on.onShown).toHaveBeenLastCalledWith({ day: "2026-12-18", show: "yes" });
  });

  it("claims no total of drafts that may be cut at 200", async () => {
    await show(17, { undated: Array.from({ length: 200 }, (_, n) => post(`d${n}`, null)) });
    expect(inside().getByRole("radio", { name: "Drafts" })).toBeTruthy(); // no number
    fireEvent.click(inside().getByRole("radio", { name: "Drafts" }));
    expect(inside().getByText("10 of 200+")).toBeTruthy();
    expect(inside().getByRole("button", { name: "Show more" })).toBeTruthy();
    expect(within(days()).getAllByRole("option").at(-1)!.textContent).toBe("No date · 200+");
  });

  it("a deleted post that Back had opened hands over to its neighbour", async () => {
    const three = ["a", "b", "c"].map((id, n) => post(id, `2026-12-16T0${n + 6}:00:00.000Z`));
    month = async () => ({ items: three });
    const { rerender } = render(view({ openId: "b", link: { day: "2026-12-20", show: null, own: false } }));
    await settle();
    const link = { day: "2026-12-16", show: "b", own: false };
    rerender(view({ openId: "b", link }));
    await settle();
    month = async () => ({ items: [three[0]!, three[2]!] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)));
    rerender(view({ link }));
    await settle();
    expect(screen.getByRole("option", { selected: true, name: /Post/ }).textContent).toContain("Post c");
  });
});

it("the day list, as a column, is told where it starts in the window, so it ends inside it", async () => {
  render(<main>{view()}</main>);
  await settle();
  days().style.position = "sticky";
  days().parentElement!.style.paddingTop = "16px";
  vi.spyOn(days().parentElement!, "getBoundingClientRect").mockReturnValue({ top: 130 } as DOMRect);
  days().closest("main")!.scrollTop = 100; // scrolled: it starts lower than it looks
  resized.forEach((f) => f());
  expect(days().style.getPropertyValue("--list-top")).toBe("246px");
});

describe("the lists beside the page", () => {
  /** Calls the observers of `el`, as a change of its size does. */
  const watched: { el: Element; tell: () => void }[] = [];
  const grew = (el: Element) => watched.filter((w) => w.el === el).forEach((w) => w.tell());
  const box = (el: Element, r: Partial<DOMRect>) => vi.spyOn(el, "getBoundingClientRect").mockReturnValue(r as DOMRect);
  beforeEach(() => {
    watched.length = 0;
    vi.stubGlobal("ResizeObserver", class { constructor(private f: () => void) {} observe(el: Element) { watched.push({ el, tell: this.f }); } unobserve() {} disconnect() {} });
  });

  it("the day list stays where it was scrolled to when the page beside it changes height", async () => {
    render(<main>{view()}</main>);
    await settle();
    await pick(3);
    box(days(), { top: 0, bottom: 100, left: 0, right: 100, height: 100, width: 100 });
    box(within(days()).getAllByRole("option")[2]!, { top: -300, bottom: -268, height: 32, left: 0, right: 100, width: 100 });
    days().scrollTop = 300;
    grew(document.querySelector("[data-preview-view]")!.parentElement!);
    expect(days().scrollTop).toBe(300);
    grew(days());
    expect(days().scrollTop).not.toBe(300);
  });

  it("the list of a day's posts is told where it starts too", async () => {
    render(<main>{view({ link: { day: "2026-12-16", show: "a", own: false } })}</main>);
    await settle();
    const posts = screen.getByRole("listbox", { name: /^Posts on/ });
    posts.parentElement!.style.position = "sticky";
    box(screen.getByRole("region", { name: "Post preview" }), { top: 190 });
    posts.closest("main")!.scrollTop = 100;
    grew(document.querySelector("[data-preview-view]")!.parentElement!);
    expect(posts.style.getPropertyValue("--list-top")).toBe("290px");
  });
});

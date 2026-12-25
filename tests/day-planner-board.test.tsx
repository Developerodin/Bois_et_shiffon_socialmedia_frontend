// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The day planner on the calendar's page, with its side panel and the address: the picked day survives both. */
const m = vi.hoisted(() => ({ request: vi.fn(), connections: vi.fn(), subs: new Set<() => void>() }));
vi.mock("@/components/settings/api", async (orig) => {
  const real = await orig<{ settingsApi: object }>();
  return { ...real, request: m.request, settingsApi: { ...real.settingsApi, connections: m.connections } };
});
// The open post itself is not what is tested here.
vi.mock("@/components/workspace/content-panels", async (orig) => ({ ...(await orig<object>()), ContentView: () => null }));
vi.mock("next/navigation", () => {
  const router = { replace: (u: string) => window.history.replaceState(null, "", u), push: (u: string) => window.history.pushState(null, "", u), refresh: () => {} };
  return {
    useRouter: () => router,
    usePathname: () => "/calendar",
    useSearchParams: () => new URLSearchParams(useSyncExternalStore((f) => (m.subs.add(f), () => m.subs.delete(f)), () => window.location.search)),
  };
});

import { FeaturesProvider } from "@/components/shell/features";
import { CalendarBoard } from "@/components/workspace/calendar-board";
import "@/components/calendar/preview-view";

const post = (id: string, scheduledFor: string | null) => ({ id, title: `Post ${id}`, channel: "X_POST", status: "AWAITING_APPROVAL", scheduledFor, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest: null });
const OUT = { ...post("out", "2026-12-14T09:00:00.000Z"), status: "PUBLISHED", latest: { version: 1, packageHash: "h", body: { caption: "Oak", hashtags: [] }, byPerson: false, check: null, review: null } };
const POSTS = [OUT, post("a", "2026-12-16T08:00:00.000Z"), post("u", null)];
const IDEA = { id: "i1", title: "Idea i1", angle: "", channels: ["X_POST"], status: "SHORTLISTED", postIds: [], evidence: [], sources: [] };
const START = { idea: { id: "i1", title: "Idea i1", angle: "" }, timeZone: "UTC", posts: [], channels: [{ channel: "X_POST", suggested: true, accounts: [{ connectionId: "x", name: "@oak" }], next: "2026-12-29T10:00:00.000Z" }] };
const real = { replace: window.history.replaceState.bind(window.history), push: window.history.pushState.bind(window.history) };
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(200))); };
const go = async (search: string) => { await act(async () => window.history.replaceState(null, "", `/calendar${search}`)); await settle(); };
const planner = () => within(document.querySelector<HTMLElement>("[data-day-planner]")!);
const day = () => planner().getByRole("heading", { level: 3 }).textContent;
let brand = 0;
const open = async (search: string) => {
  brand++;
  real.replace(null, "", `/calendar${search}`);
  render(<FeaturesProvider features={["posteditor", "scout-ideas"] as never}><main id="content"><CalendarBoard editorOn workspaceId="w" brandId={`b${brand}`} perms={["content.create", "agents.run", "agents.read", "brand.read", "publish.execute"]} userId="me" reelsOn={false} /></main></FeaturesProvider>);
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  localStorage.clear();
  window.history.replaceState = (...a) => { real.replace(...a); m.subs.forEach((f) => f()); };
  window.history.pushState = (...a) => { real.push(...a); m.subs.forEach((f) => f()); };
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  m.connections.mockResolvedValue({ connections: [], providers: [] });
  m.request.mockImplementation(async (u: string) => {
    const range = /content\?from=([^&]+)&to=([^&]+)/.exec(u)?.slice(1).map(decodeURIComponent);
    if (range) return { items: POSTS.filter((p) => p.scheduledFor && p.scheduledFor >= range[0]! && p.scheduledFor < range[1]!) };
    if (u.endsWith("/plan")) return START;
    if (u.includes("/opportunities")) return { opportunities: [IDEA], total: 1, nextCursor: null, counts: {} };
    if (u.includes("time-zone")) return { timeZone: "UTC", timeZoneSet: true };
    return { items: POSTS, campaigns: [], agents: [], workflows: [], connections: [], accounts: [], channels: [], alsoOn: [] };
  });
});
afterEach(() => {
  cleanup();
  Object.assign(window.history, { replaceState: real.replace, pushState: real.push });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("a draft opened from an empty day returns to it: closed, by Back and by Forward", async () => {
  await open("?day=2026-12-17");
  fireEvent.click(planner().getByRole("button", { name: "Open post: Post u" }));
  await settle();
  const opened = window.location.search;
  expect(new URLSearchParams(opened).get("post")).toBe("u");
  expect(new URLSearchParams(opened).get("day")).toBe("2026-12-17");
  await go("?day=2026-12-17"); // Back
  expect(day()).toContain("17");
  await go(opened); // Forward
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await settle();
  expect(day()).toContain("17");
  expect(window.location.search).toBe("?day=2026-12-17");
});

it("Back to an open post and Forward again shows the empty day picked after it", async () => {
  await open("?day=2026-12-16&show=a&post=a");
  fireEvent.click(within(screen.getByRole("listbox", { name: "Days" })).getAllByRole("option")[16]!);
  await settle();
  expect(window.location.search).toBe("?day=2026-12-17");
  await go("?day=2026-12-16&show=a&post=a");
  expect(document.querySelector("[data-day-planner]")).toBeNull();
  await go("?day=2026-12-17");
  expect(day()).toContain("17");
  expect(window.location.search).toBe("?day=2026-12-17");
});

it("Explore ideas: Plan post there starts on the picked day", async () => {
  await open("?day=2026-12-17");
  fireEvent.click(planner().getByRole("button", { name: "Explore shortlisted ideas" }));
  await settle();
  const all = screen.getAllByRole("button", { name: "Plan post: Idea i1" }).filter((b) => !b.closest("[data-day-planner]"));
  expect(all).toHaveLength(1);
  fireEvent.click(all[0]!);
  await settle();
  expect((within(screen.getByRole("dialog")).getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-17");
});

it("reads the channels again after a failure", async () => {
  m.connections.mockRejectedValueOnce(new Error("down"));
  await open("?day=2026-12-17");
  fireEvent.click(planner().getByRole("button", { name: "Try again" }));
  await settle();
  expect(m.connections).toHaveBeenCalledTimes(2);
  expect(planner().getByText("0 of 7 channels connected")).toBeTruthy();
});

it("Back with text typed in Add channel asks first; staying keeps the text, the day and the address", async () => {
  const ask = vi.fn(() => false);
  vi.stubGlobal("confirm", ask);
  await open("?day=2026-12-16&show=a&post=a");
  fireEvent.click(within(screen.getByRole("listbox", { name: "Days" })).getAllByRole("option")[16]!);
  await settle();
  fireEvent.click(planner().getByRole("button", { name: "Copy to another channel: Post out" }));
  await settle();
  fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
  const text = () => within(screen.getByRole("dialog", { name: "Add Threads" })).getAllByRole("textbox")[0] as HTMLTextAreaElement;
  fireEvent.change(text(), { target: { value: "My own words" } });
  await go("?day=2026-12-16&show=a&post=a");
  expect(ask).toHaveBeenCalledTimes(1);
  expect(text().value).toBe("My own words");
  expect(window.location.search).toBe("?day=2026-12-17");
  ask.mockReturnValue(true);
  await go("?day=2026-12-16&show=a&post=a");
  expect(screen.queryByRole("dialog", { name: "Add Threads" })).toBeNull();
  expect(new URLSearchParams(window.location.search).get("day")).toBe("2026-12-16");
});

it("gives focus back to a channel's Plan after the window it opened, set to that channel", async () => {
  await open("?day=2026-12-17");
  const button = planner().getByRole("button", { name: "Plan Pinterest" });
  button.focus();
  fireEvent.keyDown(button, { key: "Enter" });
  await settle();
  fireEvent.click(screen.getByRole("menuitem", { name: "Create a post" }));
  await settle();
  expect(screen.getByRole("dialog", { name: "New Pinterest post" })).toBeTruthy();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await settle();
  expect(document.activeElement).toBe(button);
});

it.each(["still being read", "failed"])("with a product filter whose own list is %s, another product's drafts are not shown as its", async (how) => {
  const usual = m.request.getMockImplementation()!;
  const [mine, other] = [{ ...post("mine", null), productIds: ["p1"] }, { ...post("other", null), productIds: ["p2"] }];
  m.request.mockImplementation(async (u: string) => {
    if (/content\?product=/.test(u)) return how === "failed" ? Promise.reject(new Error("down")) : new Promise(() => {});
    return /\/content$/.test(u) ? { items: [mine, other] } : usual(u);
  });
  await open("?day=2026-12-17&cf_product=p1");
  expect(planner().getByRole("button", { name: "Set date: Post mine" })).toBeTruthy();
  expect(planner().queryByRole("button", { name: "Set date: Post other" })).toBeNull();
});

it("the filter's product has no made-up name: it waits for its own, and New post then links to it", async () => {
  const usual = m.request.getMockImplementation()!;
  let answer: (v: object) => void = () => {};
  m.request.mockImplementation(async (u: string) => (/content\?product=/.test(u) ? new Promise((ok) => (answer = ok)) : usual(u)));
  await open("?day=2026-12-17&cf_product=p1");
  expect(screen.queryByText(/A product/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  expect(screen.getByText("Loading product…")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  expect(planner().getByText(/Showing one product only/)).toBeTruthy();
  fireEvent.click(planner().getByRole("button", { name: "Create a post" }));
  await settle();
  fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Channel"), { target: { value: "WRITTEN" } });
  await act(async () => answer({ items: [], filterProducts: [{ id: "p1", name: "Oak table", imageUrl: null, sku: null }] }));
  await settle();
  expect((within(screen.getByRole("dialog")).getByLabelText("Channel") as HTMLSelectElement).value).toBe("WRITTEN");
  expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove Oak table" })).toBeTruthy();
});

it.each(["not one of this brand's", "not read"])("a product %s is called unknown, and New post isn't given it", async (how) => {
  const usual = m.request.getMockImplementation()!;
  m.request.mockImplementation(async (u: string) => {
    if (!/content\?product=/.test(u)) return usual(u);
    if (how === "not read") throw new Error("down");
    return { items: [], filterProducts: [] };
  });
  await open("?day=2026-12-17&cf_product=p9");
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  expect(screen.getByText("Unknown product")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  fireEvent.click(planner().getByRole("button", { name: "Create a post" }));
  await settle();
  expect(within(screen.getByRole("dialog")).queryByRole("button", { name: /^Remove/ })).toBeNull();
});

it("a month's end at midnight keeps the day, and the text typed in a window there", async () => {
  vi.setSystemTime(new Date("2026-12-31T22:30:00Z"));
  await open("");
  fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
  await settle();
  fireEvent.click(within(screen.getByRole("listbox", { name: "Days" })).getAllByRole("option")[30]!);
  await settle();
  fireEvent.click(planner().getByRole("button", { name: "Copy to another channel: Post out" }));
  await settle();
  fireEvent.click(screen.getByRole("menuitem", { name: "Threads" }));
  const text = () => within(screen.getByRole("dialog", { name: "Add Threads" })).getAllByRole("textbox")[0] as HTMLTextAreaElement;
  fireEvent.change(text(), { target: { value: "My own words" } });
  vi.setSystemTime(new Date("2026-12-31T23:59:30Z"));
  await act(async () => void (await vi.advanceTimersByTimeAsync(90_000)));
  expect(text().value).toBe("My own words");
  expect(new URLSearchParams(window.location.search).get("day")).toBe("2026-12-31");
});

it("Explore ideas filters on the calendar's channel and product for that visit only, and says so", async () => {
  const usual = m.request.getMockImplementation()!;
  m.request.mockImplementation(async (u: string) => {
    if (/content\?product=/.test(u)) return { items: [], filterProducts: [{ id: "p1", name: "Oak table", imageUrl: null, sku: null }] };
    if (u.includes("/opportunities") && u.includes("status=review")) return { opportunities: [], total: 0, nextCursor: null, counts: {} };
    return usual(u);
  });
  const base = `/api/v1/workspaces/w/brands/b${brand + 1}`;
  const { readIdeasFilter, writeIdeasFilter } = await import("@/lib/ideas-filter");
  const own = { status: "all" as const, platforms: ["pinterest"] };
  writeIdeasFilter(base, own);
  await open("?day=2026-12-17&cf_product=p1&cf_channel=X_POST");
  fireEvent.click(planner().getByRole("button", { name: "Explore shortlisted ideas" }));
  await settle();
  const panel = () => within(document.getElementById("ideas-panel")!);
  const chips = () => within(panel().getByRole("list", { name: "Active filters" })).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
  expect(chips()).toEqual(["Remove X filter", "Remove Oak table filter", "Clear all"]);
  expect(m.request.mock.calls.some((c) => /status=shortlisted&platforms=x.*product=p1/.test(String(c[0])))).toBe(true);
  // No match says the filters are why, and undoes the product too.
  fireEvent.click(panel().getByRole("radio", { name: "To decide" }));
  await settle();
  expect(panel().getAllByText("No ideas match these filters.").length).toBeGreaterThan(0);
  fireEvent.click(panel().getByRole("button", { name: "Remove Oak table filter" }));
  await settle();
  expect(chips()).toEqual(["Remove X filter", "Clear all"]);
  expect(readIdeasFilter(base)).toEqual(own);
  // Pressed again with the panel open: the calendar's filters again.
  fireEvent.click(document.querySelector("[data-day-planner]")!.querySelectorAll("button")[[...document.querySelectorAll("[data-day-planner] button")].findIndex((b) => /Explore/.test(b.textContent!))]!);
  await settle();
  expect(chips()).toContain("Remove Oak table filter");
  fireEvent.click(panel().getAllByRole("button", { name: "Clear all" })[0]!);
  await settle();
  expect(panel().queryByRole("list", { name: "Active filters" })).toBeNull();
  expect(readIdeasFilter(base)).toEqual(own);
});

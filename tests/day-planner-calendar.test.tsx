// @vitest-environment jsdom
import { useState, useSyncExternalStore } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** The day planner in the whole calendar: its windows, another month's day, and closing the review panel. */
const m = vi.hoisted(() => ({ request: vi.fn(), subs: new Set<() => void>() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/calendar",
  useSearchParams: () => new URLSearchParams(useSyncExternalStore((f) => (m.subs.add(f), () => m.subs.delete(f)), () => window.location.search)),
}));

import { FeaturesProvider } from "@/components/shell/features";
import { ContentPanel } from "@/components/workspace/content-panels";

const POSTS = [{ id: "a", title: "Post a", channel: "X_POST", status: "AWAITING_APPROVAL", scheduledFor: "2026-12-16T08:00:00.000Z", pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest: null }];
const replaceState = window.history.replaceState.bind(window.history);
let base = 0;
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(200))); };
function Panel() {
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).get("post"));
  // As the calendar page does: the panel goes, then the address.
  const close = () => { setOpen(null); window.history.replaceState(null, "", window.location.href.replace(/post=\w+&?/, "")); };
  return <ContentPanel previewOn base={`/api/v1/workspaces/w/brands/dc${base}`} perms={["content.create", "agents.run", "brand.read"]} me={null} filter={{}} onFilter={() => {}} onOpen={() => {}} onClose={close} selectedId={open} onOpenIdeas={() => {}} />;
}
const open = async (search: string) => {
  base++;
  replaceState(null, "", `/calendar${search}`);
  render(<FeaturesProvider features={["posteditor"] as never}><Panel /></FeaturesProvider>);
  await settle();
};
const planner = () => within(document.querySelector<HTMLElement>("[data-day-planner]")!);

beforeAll(async () => {
  window.history.replaceState = (...a) => { replaceState(...a); m.subs.forEach((f) => f()); };
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  await import("@/components/calendar/preview-view");
});
afterAll(() => { window.history.replaceState = replaceState; });
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  localStorage.clear();
  m.request.mockImplementation(async (u: string) => {
    const range = /content\?from=([^&]+)&to=([^&]+)/.exec(u)?.slice(1).map(decodeURIComponent);
    if (range) return { items: POSTS.filter((p) => p.scheduledFor >= range[0]! && p.scheduledFor < range[1]!) };
    return u.includes("time-zone") ? { timeZone: "UTC", timeZoneSet: true } : { items: POSTS, campaigns: [], agents: [], opportunities: [], workflows: [], connections: [], accounts: [], channels: [] };
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the day planner in the calendar", () => {
  it("opens an address with an empty day, and New post set to it", async () => {
    await open("?day=2026-12-17");
    expect(window.location.search).toBe("?day=2026-12-17");
    fireEvent.click(planner().getByRole("button", { name: "Create a post" }));
    await settle();
    expect((within(screen.getByRole("dialog")).getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-17");
  });

  it.each(["Create a post", "Generate content with agents"])("gives focus back after Esc in %s", async (name) => {
    await open("?day=2026-12-17");
    const button = planner().getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
    await settle();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("opens the agents' window", async () => {
    await open("?day=2026-12-17");
    fireEvent.click(planner().getByRole("button", { name: "Generate content with agents" }));
    await settle();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("goes on to the next planned day in another month, address and focus included", async () => {
    POSTS.push({ ...POSTS[0]!, id: "jan", title: "Post jan", scheduledFor: "2027-01-04T09:00:00.000Z" });
    await open("?day=2026-12-31");
    const next = planner().getByRole("button", { name: /^Go to .*4/ });
    POSTS.pop();
    next.focus();
    fireEvent.click(next);
    await settle();
    expect(screen.getByRole("heading", { name: "January 2027" })).toBeTruthy();
    expect(window.location.search).toBe("?day=2027-01-04");
    expect(document.querySelector("[data-day-planner]")!.contains(document.activeElement)).toBe(true);
  });

  it("closes the review panel for a day without posts, and the address agrees", async () => {
    await open("?post=a&day=2026-12-16&show=a");
    fireEvent.click(within(screen.getByRole("listbox", { name: "Days" })).getAllByRole("option")[16]!);
    await settle();
    expect(planner().getByText("No posts scheduled")).toBeTruthy();
    expect(window.location.search).toBe("?day=2026-12-17");
  });
});

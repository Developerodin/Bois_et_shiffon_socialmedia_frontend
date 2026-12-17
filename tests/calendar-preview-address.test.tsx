// @vitest-environment jsdom
import { useState, useSyncExternalStore } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Preview's day and post in the address (?day=&show=): links, the view they open, and Back and Forward. */
const m = vi.hoisted(() => ({ request: vi.fn(), subs: new Set<() => void>() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/calendar",
  useSearchParams: () => new URLSearchParams(useSyncExternalStore((f) => (m.subs.add(f), () => m.subs.delete(f)), () => window.location.search)),
}));

import { CalendarSkeleton } from "@/components/calendar/calendar-skeletons";
import { FeaturesProvider } from "@/components/shell/features";
import { ContentPanel } from "@/components/workspace/content-panels";
import { filterFromSearch } from "@/lib/calendar-filter";

const post = (id: string, scheduledFor: string | null, over: object = {}) => ({ id, title: `Post ${id}`, channel: "X_POST", status: "AWAITING_APPROVAL", scheduledFor, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest: null, ...over });
const POSTS = [post("a", "2026-12-16T08:00:00.000Z"), post("b", "2026-12-16T09:00:00.000Z"), post("c", "2026-12-20T09:00:00.000Z"), post("n", "2026-11-05T09:00:00.000Z"), post("m", "2026-11-05T10:00:00.000Z"), post("edge", "2026-11-30T09:00:00.000Z"), post("u", null), post("v", null)];

const replaceState = window.history.replaceState.bind(window.history);
const pushed = vi.fn();
let base = 0;
let openPost: (id: string | null) => void = () => {};
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(200))); };
function Panel({ preview }: { preview: boolean }) {
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).get("post"));
  openPost = setOpen;
  return <ContentPanel previewOn={preview} base={`/b${base}`} perms={["content.create", "brand.read"]} me={null} filter={filterFromSearch(new URLSearchParams(window.location.search))} onFilter={() => {}} onOpen={() => {}} selectedId={open} onOpenIdeas={() => {}} />;
}
const go = async (search: string) => { await act(async () => window.history.replaceState(null, "", `/calendar${search}`)); await settle(); };
const open = async (search: string, kept = "list", preview = true) => {
  base++;
  localStorage.setItem("cal.view.v1", kept);
  replaceState(null, "", `/calendar${search}`);
  render(<FeaturesProvider features={(preview ? ["posteditor", "scout-ideas"] : ["scout-ideas"]) as never}><Panel preview={preview} /></FeaturesProvider>);
  await settle();
};
const view = () => screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")?.textContent;
const choose = async (name: string) => { fireEvent.click(screen.getByRole("tab", { name })); await settle(); };
const selected = () => within(screen.getByRole("listbox", { name: /^Posts/ })).getByRole("option", { selected: true }).textContent;
const next = async () => { fireEvent.click(screen.getAllByRole("button", { name: "Next post" })[0]); await settle(); };
const address = () => window.location.search;

beforeAll(async () => {
  window.history.replaceState = (...a) => { replaceState(...a); m.subs.forEach((f) => f()); };
  window.history.pushState = pushed;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  await import("@/components/calendar/preview-view");
});
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  localStorage.clear();
  pushed.mockReset();
  m.request.mockImplementation(async (u: string) => {
    const range = /content\?from=([^&]+)&to=([^&]+)/.exec(u)?.slice(1).map(decodeURIComponent);
    if (range) return { items: POSTS.filter((p) => p.scheduledFor && p.scheduledFor >= range[0] && p.scheduledFor < range[1]) };
    return u.includes("time-zone") ? { timeZone: "UTC", timeZoneSet: true } : { items: POSTS, campaigns: [], agents: [], opportunities: [], workflows: [], connections: [] };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Preview in the address", () => {
  it("opens on the day's month and the post it names, for this visit only", async () => {
    await open("?day=2026-11-05&show=m&cf_status=awaiting");
    expect(view()).toBe("Preview");
    expect(screen.getByRole("heading", { name: "November 2026" })).toBeTruthy();
    expect(selected()).toContain("Post m");
    expect(address()).toBe("?day=2026-11-05&show=m&cf_status=awaiting");
    expect(localStorage.getItem("cal.view.v1")).toBe("list");
  });

  it("follows the post in place, without a history entry, and leaves with the view", async () => {
    await open("?at=2026-12", "preview");
    expect(view()).toBe("Month");
    await choose("Preview");
    expect(address()).toBe("?at=2026-12&day=2026-12-16&show=a");
    await next();
    expect(address()).toBe("?at=2026-12&day=2026-12-16&show=b");
    expect(view()).toBe("Preview");
    expect(pushed).not.toHaveBeenCalled();
    await choose("Month");
    expect(view()).toBe("Month");
    expect(address()).toBe("?at=2026-12");
  });

  it("is what a refresh opens over ?at=", async () => {
    await open("?at=2026-11&day=2026-12-20&show=c");
    expect([view(), selected()]).toEqual(["Preview", expect.stringContaining("Post c")]);
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeTruthy();
  });

  it("follows Back and Forward, other months included", async () => {
    await open("?day=2026-12-16&show=b");
    await go("?day=2026-11-05&show=m");
    expect(selected()).toContain("Post m");
    await go("?day=2026-12-16&show=b");
    expect(selected()).toContain("Post b");
    await go("");
    expect(view()).toBe("List");
  });

  it("pages months without being pulled back to the day it left", async () => {
    await open("?day=2026-12-16&show=b");
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await settle();
    expect(address()).toBe("?day=2026-11-05&show=n");
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await settle();
    expect(screen.getByText("Nothing planned this month")).toBeTruthy();
    expect(address()).toBe("?day=2026-10-01");
  });

  it("opens a month on the same day whichever month it is reached from", async () => {
    await open("?day=2026-12-16&show=a");
    for (const name of ["Next month", "Previous month"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      await settle();
    }
    expect(address()).toBe("?day=2026-12-16&show=a");
  });

  it("names the posts without a date", async () => {
    await open("?day=none&show=v");
    expect([view(), selected()]).toEqual(["Preview", expect.stringContaining("Post v")]);
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeTruthy();
    expect(address()).toBe("?day=none&show=v");
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await settle();
    expect(address()).toBe("?day=2026-11-05&show=n");
  });

  it("gives way to the post open in the review panel, and waits while the two disagree", async () => {
    await open("?post=b&day=2026-12-20&show=c");
    expect(selected()).toContain("Post b");
    expect(address()).toBe("?post=b&day=2026-12-16&show=b");
    act(() => openPost("a")); // the panel moved on; its own address change hasn't come yet
    await settle();
    expect(address()).toBe("?post=b&day=2026-12-16&show=b");
    await go("?post=a&day=2026-12-16&show=b");
    expect(address()).toBe("?post=a&day=2026-12-16&show=a");
  });

  it("ignores a malformed day, and a post of another day", async () => {
    await open("?day=2026-02-30&show=b");
    expect([view(), address()]).toEqual(["List", "?day=2026-02-30&show=b"]);
    cleanup();
    await open("?day=2026-12-16&show=foreign");
    expect(selected()).toContain("Post a");
    expect(address()).toBe("?day=2026-12-16&show=a");
  });

  it("does nothing without the flag", async () => {
    await open("?day=2026-12-16&show=b", "month", false);
    expect([view(), address()]).toEqual(["Month", "?day=2026-12-16&show=b"]);
  });

  it("loads in Preview's shape over a kept List, and not without the flag", () => {
    replaceState(null, "", "/calendar?day=2026-12-16");
    localStorage.setItem("cal.view.v1", "list");
    const shape = (features: string[]) => render(<FeaturesProvider features={features as never}><CalendarSkeleton /></FeaturesProvider>).container.innerHTML;
    const list = shape([]);
    const linked = shape(["posteditor"]);
    localStorage.setItem("cal.view.v1", "preview");
    expect(linked).toBe(shape(["posteditor"]));
    expect(linked).not.toBe(list);
  });
});

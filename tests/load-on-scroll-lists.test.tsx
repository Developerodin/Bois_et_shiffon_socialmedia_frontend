// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));
vi.mock("next/navigation", () => {
  const router = { push: () => {} };
  return { usePathname: () => "/crm", useSearchParams: () => new URLSearchParams(), useRouter: () => router };
});
vi.mock("@/components/shell/brand-zone", async (o) => ({ ...(await o<object>()), useBrandTimes: () => ({ fmt: () => "10:00", yours: () => null, zones: { brand: "UTC", viewer: "UTC" } }) }));

import { CustomersTab } from "@/components/crm/customers/customers-tab";
import { FollowUpsTab } from "@/components/crm/follow-ups/follow-ups-tab";
import { ApiError } from "@/components/settings/api";
import { FeaturesProvider } from "@/components/shell/features";
import { IdeasPanel } from "@/components/workspace/content-panels";
import { AUTO_LOAD_MAX, clearIdeasFilters } from "@/lib/ideas-filter";

let b = "";
let n = 0;
/** The page size, how many pages there are, and whether a page past the first is refused. */
let list: { size: number; pages: number; fail: boolean };
let asked: string[];
let near = false;

beforeEach(() => {
  b = `l${++n}`;
  list = { size: 50, pages: 10, fail: false };
  asked = [];
  near = false;
  clearIdeasFilters();
  StubIntersectionObserver.reset();
  vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
  HTMLElement.prototype.scrollIntoView = () => {}; // jsdom has none
  // The scroller is 600 px tall; the Load more row is far below it, or right under it when `near`.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const top = this.tagName === "MAIN" ? 0 : near ? 1100 : 9000;
    const height = this.tagName === "MAIN" ? 600 : 40;
    return { top, bottom: top + height, left: 0, right: 400, width: 400, height, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  });
  m.request.mockImplementation(async (url: string) => {
    const rows = /\/(crm\/customers|crm\/conversations|crm\/follow-ups|opportunities)(\?|$)/.test(url) && !url.includes("counts");
    if (!rows) return new Promise(() => {});
    const q = new URL(url, "http://x").searchParams;
    const page = Number(q.get("cursor") ?? 0);
    const size = Number(q.get("limit") ?? list.size);
    if (page > 0) asked.push(url);
    if (page > 0 && list.fail) throw new ApiError(500, "No");
    const ids = Array.from({ length: size }, (_, i) => `r${page}-${i}`);
    const nextCursor = page + 1 < list.pages ? String(page + 1) : null;
    return {
      nextCursor, total: list.pages * list.size, facets: null,
      customers: ids.map((id) => ({ id, displayName: id, role: null, company: null, lastActivityAt: "2026-12-01T00:00:00Z", nextAction: null, nextActionDue: null })),
      conversations: ids.map((id) => ({ id, customer: { displayName: id }, subject: null, state: "NEEDS_REPLY", overdue: false, ownerId: null, nextAction: null, nextActionDue: null, lastMessageAt: "2026-12-01T00:00:00Z" })),
      opportunities: ids.map((id) => ({ id, title: id, summary: "", angle: "", reason: "", channels: [], sources: [], products: [], signals: [], status: "NEW", decision: "RECOMMEND", createdAt: "2026-12-01T00:00:00Z", validUntil: null })),
    };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  m.request.mockReset();
});

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
const show = async (el: ReactElement) => {
  render(<main><FeaturesProvider features={["scout-ideas"] as never}>{el}</FeaturesProvider></main>);
  await settle();
};
/** Scrolls close to the end and stays there, however many pages come. */
const scrollDown = async () => {
  near = true;
  act(() => StubIntersectionObserver.last().trigger([{ isIntersecting: true }]));
  await settle();
  await settle();
};
const lists = [
  { name: "customers", size: 50, el: () => <CustomersTab w="w" b={b} access={{ admin: true } as never} />, button: "Load more" },
  { name: "follow-ups", size: 100, el: () => <FollowUpsTab w="w" b={b} canManage canDraft />, button: "Load more" },
  { name: "the Ideas panel", size: 20, el: () => <IdeasPanel base={`/w/${b}`} perms={["agents.read"]} onRunScout={() => {}} />, button: "Load more ideas" },
];

describe("lists that load the next page while scrolling", () => {
  for (const l of lists) {
    it(`${l.name}: nothing until the end is near, then up to ${AUTO_LOAD_MAX} rows; the button stays past that`, async () => {
      list.size = l.size;
      list.pages = 30;
      await show(l.el());
      expect(asked).toHaveLength(0);
      const io = StubIntersectionObserver.last();
      expect((io.root as Element).tagName).toBe("MAIN");
      expect(io.rootMargin).toBe("0px 0px 600px 0px");
      await scrollDown();
      expect(screen.getAllByText(/^r\d+-\d+$/)).toHaveLength(AUTO_LOAD_MAX);
      const before = asked.length;
      fireEvent.click(screen.getByRole("button", { name: l.button }));
      await settle();
      expect(asked.length).toBe(before + 1);
    });

    it(`${l.name}: a failed page stops it until the button is pressed`, async () => {
      list = { size: l.size, pages: 30, fail: true };
      await show(l.el());
      await scrollDown();
      expect(asked).toHaveLength(1);
      expect(screen.getByRole("alert").textContent).toMatch(/Couldn.t load more/);
      expect((screen.getByRole("button", { name: l.button }) as HTMLButtonElement).disabled).toBe(false);
    });
  }

  it("the Ideas panel never loads by itself while Translate is on: each page would be translated again", async () => {
    list.size = 20;
    await show(lists[2]!.el());
    fireEvent.click(screen.getByRole("button", { name: /Translate/ }));
    await settle();
    near = true;
    act(() => StubIntersectionObserver.instances.forEach((io) => io.trigger([{ isIntersecting: true }])));
    await settle();
    expect(asked).toHaveLength(0);
  });

  // On a phone the open item is below the list: a page loading by itself would push it off the screen.
  for (const l of lists.slice(0, 2)) {
    it(`${l.name}: nothing loads by itself while one is open below the list; the button still does`, async () => {
      await show(l.el());
      fireEvent.click(screen.getByRole("button", { name: /r0-3(?!\d)/ }));
      await settle();
      near = true;
      act(() => StubIntersectionObserver.last().trigger([{ isIntersecting: true }]));
      await settle();
      expect(asked).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: l.button }));
      await settle();
      expect(asked).toHaveLength(1);
    });
  }

  for (const l of lists.slice(0, 2)) {
    it(`${l.name}: a page already on its way adds nothing once one is open below the list; asked for by the button it does`, async () => {
      await show(l.el());
      const answer = m.request.getMockImplementation()!;
      let go = () => {};
      m.request.mockImplementation(async (url: string) => {
        if (url.includes("cursor=")) await new Promise<void>((r) => (go = r));
        return answer(url);
      });
      const second = () => screen.queryByRole("button", { name: /r1-3(?!\d)/ });
      await scrollDown();
      fireEvent.click(screen.getByRole("button", { name: /r0-3(?!\d)/ }));
      await act(async () => go());
      await settle();
      expect(second()).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: l.button }));
      await act(async () => go());
      await settle();
      expect(second()).not.toBeNull();
    });
  }

  it("customers: nothing loads by itself while the New customer form is open", async () => {
    await show(lists[0].el());
    fireEvent.click(screen.getByRole("button", { name: "New customer" }));
    near = true;
    act(() => StubIntersectionObserver.last().trigger([{ isIntersecting: true }]));
    await settle();
    expect(asked).toHaveLength(0);
  });

  it("customers: nothing loads while the Companies view hides the list", async () => {
    await show(lists[0]!.el());
    fireEvent.click(screen.getByRole("radio", { name: "Companies" }));
    near = true;
    act(() => StubIntersectionObserver.instances.forEach((io) => io.trigger([{ isIntersecting: true }])));
    await settle();
    expect(asked).toHaveLength(0);
  });
});

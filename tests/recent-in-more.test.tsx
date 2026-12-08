// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ wide: false }));
vi.mock("@/lib/media-query", () => ({ useMediaQuery: () => m.wide }));

import { pickedFromMore, setTopBarMoreItem, takePickedFromMore, useTopBarMoreItem } from "@/components/shell/top-bar-more";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RecentMenu } from "@/components/workspace/recent-menu";
import { recentOpener } from "@/components/workspace/use-peek";
import { writeRecent } from "@/lib/recent";

/**
 * Below 380 px the Overview's Recent sits in the top bar's More menu (R11): the page hands it over through a small
 * store, More shows its rows, and a peek opened from it gives focus back to More while Recent's own button is hidden.
 */
beforeAll(() => {
  // Radix's popper measures its trigger; jsdom has no layout.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
beforeEach(() => {
  localStorage.clear();
  takePickedFromMore();
});
afterEach(() => {
  cleanup();
  setTopBarMoreItem(null);
  document.body.innerHTML = "";
});

describe("the top bar's More store", () => {
  it("hands a page's entry to the top bar and takes it back", () => {
    const { result } = renderHook(() => useTopBarMoreItem());
    expect(result.current).toBeNull();
    act(() => setTopBarMoreItem(<span>Recent</span>));
    expect(result.current).toEqual(<span>Recent</span>);
    act(() => setTopBarMoreItem(null));
    expect(result.current).toBeNull();
  });

  it("a pick from More is read once", () => {
    expect(takePickedFromMore()).toBe(false);
    pickedFromMore();
    expect(takePickedFromMore()).toBe(true);
    expect(takePickedFromMore()).toBe(false);
  });
});

const KEY = "recent.test";
const more = (onOpen = vi.fn()) =>
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>More</DropdownMenuTrigger>
      <DropdownMenuContent>
        <RecentMenu variant="sub" storageKey={KEY} base="/b" docs={null} agents={null} canAgents={false} onOpen={onOpen} />
      </DropdownMenuContent>
    </DropdownMenu>,
  );

describe("Recent inside More", () => {
  it("below 380 px: its rows under Recently opened; picking one opens it and keeps More from taking focus back", () => {
    m.wide = false;
    writeRecent(KEY, { kind: "post", id: "p1", at: Date.now() });
    const onOpen = vi.fn();
    more(onOpen);
    expect(screen.getByText("Recently opened")).toBeTruthy();
    const row = screen.getByRole("menuitem", { name: /Post ·/ });
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith({ kind: "content", id: "p1" });
    expect(takePickedFromMore()).toBe(true);
  });

  it("from 380 px it renders nothing: Recent has its own button", () => {
    m.wide = true;
    writeRecent(KEY, { kind: "post", id: "p1", at: Date.now() });
    more();
    expect(screen.queryByText("Recently opened")).toBeNull();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});

describe("focus back after a peek opened from Recent", () => {
  const top = () => {
    document.body.innerHTML = `<button id="recent-menu">Recent</button><button data-top-more aria-label="More"></button>`;
    return { recent: document.getElementById("recent-menu")!, more: document.querySelector<HTMLElement>("[data-top-more]")! };
  };

  it("goes to Recent's button when it shows", () => {
    const { recent } = top();
    recent.checkVisibility = () => true;
    expect(recentOpener()).toBe(recent);
  });

  it("goes to More when Recent's button is hidden (below 380 px)", () => {
    const { recent, more: moreButton } = top();
    recent.checkVisibility = () => false;
    expect(recentOpener()).toBe(moreButton);
  });
});

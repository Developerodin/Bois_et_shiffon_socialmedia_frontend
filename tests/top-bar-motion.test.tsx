// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CREDITS_POPOVER_ID, CreditsChip } from "@/components/shell/credits-chip";
import { NotificationBell, popoverPlacement } from "@/components/shell/notification-bell";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ count: 0, notifications: [], nextCursor: null }))));
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

describe("the credits box", () => {
  /** jsdom lays nothing out and has no popovers: the chip's and More's boxes, and the event the browser sends. */
  const openWith = (chipShown: boolean) => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => (chipShown ? 120 : 0));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { bottom: 58, right: this.hasAttribute("data-top-more") ? 1000 : 900 } as DOMRect;
    });
    render(
      <>
        <CreditsChip workspaceId="w" base={null} />
        <button data-top-more="">More</button>
      </>,
    );
    const box = document.getElementById(CREDITS_POPOVER_ID)!;
    fireEvent(box, Object.assign(new Event("beforetoggle"), { newState: "open", oldState: "closed" }));
    return box;
  };

  it("opens under its button", () => {
    const box = openWith(true);
    expect([box.style.top, box.style.right, box.style.width]).toEqual(["66px", `${window.innerWidth - 900}px`, "288px"]);
    expect([...box.classList]).toEqual(expect.arrayContaining(["popover-motion", "origin-top-right"]));
  });

  it("opens under More where the button is hidden", () => {
    expect(openWith(false).style.right).toBe(`${window.innerWidth - 1000}px`);
  });

  it("stays 8 px inside a window narrower than itself", () => {
    expect(popoverPlacement({ bottom: 58, right: 250 }, { width: 280, height: 600 }, 288)).toMatchObject({ right: 8, width: 264 });
  });
});

describe("the bell's panel", () => {
  const bell = () => screen.getByRole("button", { name: /^Notifications/ });

  it("grows from under the bell, and Escape gives focus back to it", async () => {
    render(<NotificationBell workspaceId="w" brandId={null} />);
    fireEvent.click(bell());
    await tick();
    const panel = screen.getByRole("dialog", { name: /^Notifications/ });
    expect([...panel.classList]).toEqual(expect.arrayContaining(["menu-motion", "origin-top-right"]));
    expect(panel.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await tick();
    expect(document.activeElement).toBe(bell());
  });

  it("leaves focus with whatever took it while the panel closed", async () => {
    render(
      <>
        <NotificationBell workspaceId="w" brandId={null} />
        <input aria-label="Other" />
      </>,
    );
    fireEvent.click(bell());
    await tick();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    screen.getByLabelText("Other").focus();
    await tick();
    expect(document.activeElement).toBe(screen.getByLabelText("Other"));
  });
});

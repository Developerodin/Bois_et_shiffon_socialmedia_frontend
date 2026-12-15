// @vitest-environment jsdom
import fs from "node:fs";
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement as h, useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useSearchParams: () => new URLSearchParams() }));

import { AssistantProvider, useAssistant } from "@/components/shell/assistant-state";
import { AssistantFab } from "@/components/shell/assistant-panel";

/** Owner 2026-12-14: the docked chat can be hidden behind a floating button, and the choice is remembered. */
function Probe() {
  const { hidden, setHidden } = useAssistant();
  return h("button", { onClick: () => setHidden(!hidden) }, hidden ? "hidden" : "shown");
}

function Unread() {
  const { setUnread } = useAssistant();
  useEffect(() => setUnread(true), [setUnread]);
  return null;
}

afterEach(() => {
  cleanup();
  document.cookie = "bc.assistant.hidden=; path=/; max-age=0";
});

describe("assistant hidden state", () => {
  it("starts shown, remembers hiding in a cookie, and clears it when shown again", () => {
    render(h(AssistantProvider, null, h(Probe)));
    const b = screen.getByRole("button");
    expect(b.textContent).toBe("shown");
    act(() => b.click());
    expect(b.textContent).toBe("hidden");
    expect(document.cookie).toContain("bc.assistant.hidden=1");
    act(() => b.click());
    expect(document.cookie).not.toContain("bc.assistant.hidden=1");
  });

  it("starts from the server's cookie value, so the first render is already hidden", () => {
    render(h(AssistantProvider, { initialHidden: true, children: null }, h(Probe)));
    expect(screen.getByRole("button").textContent).toBe("hidden");
  });
});

/**
 * The layout runs on the server, where a constant imported from a "use client" file is a client reference, not its value:
 * the cookie was never found and the chat came back on every reload.
 */
describe("the hidden cookie's name", () => {
  it("is read by the shell layout from a module that isn't client-only", () => {
    const layout = fs.readFileSync("app/(shell)/layout.tsx", "utf8");
    const from = /import \{[^}]*\bHIDDEN_COOKIE\b[^}]*\} from "@\/([^"]+)"/.exec(layout)?.[1];
    expect(from).toBeTruthy();
    const file = [`${from}.ts`, `${from}.tsx`].find((f) => fs.existsSync(f))!;
    expect(fs.readFileSync(file, "utf8")).not.toMatch(/^["']use client["']/);
  });
});

function width(wide: boolean) {
  window.matchMedia = ((q: string) => ({ matches: wide, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
}

describe("assistant floating button", () => {
  it("opens the drawer below 1280 px, pointing at the panel, and says when there is a new message", () => {
    width(false);
    render(h(AssistantProvider, null, h(AssistantFab), h(Unread)));
    const b = screen.getByRole("button");
    expect(b.getAttribute("aria-label")).toBe("Ask Bois & Chiffons, new message");
    expect(b.getAttribute("aria-haspopup")).toBe("dialog");
    expect(b.getAttribute("aria-expanded")).toBe("false");
    expect(b.getAttribute("aria-controls")).toBe("assistant-panel");
  });

  it("publishes its width as --assistant-fab-w only while it shows, so bottom-right rows stay clear of it", () => {
    width(true);
    const root = document.documentElement.style;
    render(h(AssistantProvider, { initialHidden: true, children: null }, h(AssistantFab), h(Probe)));
    expect(root.getPropertyValue("--assistant-fab-w")).toBe("5rem");
    act(() => screen.getByRole("button", { name: "hidden" }).click());
    expect(root.getPropertyValue("--assistant-fab-w")).toBe("");
  });

  it("brings a hidden column back on a wide docking page and focuses the composer", () => {
    width(true);
    const aside = document.createElement("aside");
    aside.id = "assistant-panel";
    aside.tabIndex = -1;
    const box = document.createElement("textarea");
    aside.append(box);
    document.body.append(aside);
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => (cb(0), 0));
    render(h(AssistantProvider, { initialHidden: true, children: null }, h(AssistantFab), h(Probe)));
    const fab = screen.getByRole("button", { name: "Ask Bois & Chiffons" });
    expect(fab.getAttribute("aria-haspopup")).toBeNull();
    act(() => fab.click());
    expect(document.activeElement).toBe(box);
    // Shown again: the button goes.
    // Docked again: the button stays in the HTML but CSS hides it from 1280 px (no hydration mismatch).
    expect(document.getElementById("assistant-fab")?.className).toContain("xl:hidden");
    raf.mockRestore();
    aside.remove();
  });
});

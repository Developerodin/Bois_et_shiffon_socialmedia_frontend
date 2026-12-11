// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The zone's own read and write, and a one-button picker: this is about what Discard leaves behind.
vi.mock("@/components/shell/brand-zone", () => ({
  saveBrandZone: vi.fn(async () => Promise.reject(new Error("down"))),
  useBrandZone: () => ({ zone: "Europe/Paris", stored: "Europe/Paris", known: true, failed: false, viewer: "Europe/Paris", retry: () => {} }),
}));
vi.mock("@/components/settings/zone-combobox", () => ({
  ZoneCombobox: ({ onPick }: { onPick: (zone: string) => void }) => <button onClick={() => onPick("Asia/Tokyo")}>Pick Tokyo</button>,
}));

import { discardFromBar, getUnsaved } from "@/components/context/unsaved";
import { TimeZoneTab } from "@/components/settings/time-zone-tab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The tab with both sections loaded; every save fails. */
async function open() {
  const slots = JSON.stringify({ postingSlots: { days: [1], time: "18:30" } });
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "PUT") throw new Error("down");
    return new Response(slots, { status: 200, headers: { "content-type": "application/json" } });
  }));
  render(<TimeZoneTab workspaceId="w" brandId="b" canEdit />);
  await screen.findByRole("button", { name: "Save schedule" });
}

describe("Settings → Time & scheduling: the bar's Discard after a failed save", () => {
  it("the time zone goes back and the message goes away", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Pick Tokyo" }));
    fireEvent.click(screen.getByRole("button", { name: "Save time zone" }));
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    act(() => discardFromBar());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Pick a time zone to change it.")).toBeTruthy();
    expect(getUnsaved().entries).toEqual([]);
  });

  it("the posting schedule goes back and the message goes away", async () => {
    await open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Tuesday" }));
    fireEvent.click(screen.getByRole("button", { name: "Save schedule" }));
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    act(() => discardFromBar());
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("checkbox", { name: "Tuesday" }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("Change the days or the time to save.")).toBeTruthy();
    expect(getUnsaved().entries).toEqual([]);
  });
});

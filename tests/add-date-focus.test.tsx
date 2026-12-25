// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

/** "Add date" in the post panel goes away once the date is saved: keyboard focus then goes to the panel's title. */
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/settings/api", async (orig) => ({ ...(await orig<object>()), request: m.request }));

import { getUnsaved, registerUnsaved } from "@/components/context/unsaved";
import { AddDateButton } from "@/components/workspace/post-date-field";

function Panel() {
  const [dated, setDated] = useState(false);
  return (
    <aside>
      <p data-peek-title tabIndex={-1}>Post u</p>
      {!dated && <AddDateButton base="/ad/1" id="u" title="Post u" status="APPROVED" perms={["content.create"]} onChanged={() => setDated(true)} />}
    </aside>
  );
}
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("closing asks about a changed date only, not about a note typed elsewhere, which stays", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  const settle = async () => { for (let n = 0; n < 20; n++) await act(async () => void (await vi.advanceTimersByTimeAsync(20))); };
  const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
  m.request.mockImplementation(async (u: string) => (u.includes("time-zone") ? { timeZone: "UTC", timeZoneSet: true } : { scheduledFor: null }));
  const note = registerUnsaved(Symbol("note"));
  render(<Panel />);
  const open = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Add date" }));
    await settle();
  };
  const escape = () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await open();
  escape();
  expect(ask).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(getUnsaved().entries).toHaveLength(1);
  await open();
  fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Date"), { target: { value: "2026-12-20" } });
  escape();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("dialog")).toBeTruthy();
  note();
  ask.mockRestore();
});

it("moves focus to the panel's title after saving", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z") });
  const settle = async () => { for (let n = 0; n < 20; n++) await act(async () => void (await vi.advanceTimersByTimeAsync(20))); };
  m.request.mockImplementation(async (u: string) => (u.includes("time-zone") ? { timeZone: "UTC", timeZoneSet: true } : { scheduledFor: null }));
  render(<Panel />);
  fireEvent.click(screen.getByRole("button", { name: "Add date" }));
  await settle();
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Date"), { target: { value: "2026-12-20" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  await settle();
  expect(screen.queryByRole("button", { name: "Add date" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByText("Post u"));
});

// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostingSlotsSection } from "@/components/settings/posting-slots";
import type { PostingSlotsDto } from "@/shared";

beforeEach(() => vi.restoreAllMocks());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open(postingSlots: PostingSlotsDto["postingSlots"], canEdit: boolean, viewer = "Europe/Paris") {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ postingSlots }), { status: 200, headers: { "content-type": "application/json" } })));
  const { container } = render(<PostingSlotsSection base="/api" zone="Asia/Kolkata" zoneSet zoneUsable pendingZone={null} viewer={viewer} canEdit={canEdit} />);
  await screen.findByText(/^The Planner dates the posts it plans on/);
  return container;
}

describe("the posting schedule for read-only people", () => {
  it("is text only: the days and time in a sentence, with their own time under it", async () => {
    const c = await open({ days: [1, 3], time: "18:30" }, false);
    expect(screen.getByText("The Planner dates the posts it plans on Monday and Wednesday at 18:30 Kolkata time.")).toBeTruthy();
    // Paris is 3.5 or 4.5 hours behind Kolkata, by season.
    expect(screen.getByText(/^= 1[45]:00 your time$/)).toBeTruthy();
    expect(c.querySelectorAll("input, button, select, fieldset")).toHaveLength(0);
  });

  it("shows no second time when the clocks agree", async () => {
    await open({ days: [1], time: "18:30" }, false, "Asia/Kolkata");
    expect(screen.queryByText(/your time/)).toBeNull();
  });

  it("an editor keeps the days, the time and one hint beside it", async () => {
    const c = await open({ days: [1, 3], time: "18:30" }, true);
    expect(c.querySelectorAll("input")).toHaveLength(8);
    expect(screen.getAllByText(/your time$/)).toHaveLength(1);
  });
});

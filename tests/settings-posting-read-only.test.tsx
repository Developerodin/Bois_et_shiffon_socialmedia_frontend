// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostingSlotsSection } from "@/components/settings/posting-slots";
import type { PostingSlotsDto } from "@/shared";

beforeEach(() => vi.restoreAllMocks());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open(postingSlots: PostingSlotsDto["postingSlots"], canEdit: boolean, viewer = "Europe/Paris", zone = { zone: "Asia/Kolkata", zoneSet: true, zoneUsable: true }) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ postingSlots }), { status: 200, headers: { "content-type": "application/json" } })));
  const { container } = render(<PostingSlotsSection base="/api" {...zone} pendingZone={null} viewer={viewer} canEdit={canEdit} />);
  await screen.findByText(/^(The Planner dates the posts it plans on|No days chosen)/);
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

  it("names the day when the viewer's isn't the business's, as an editor sees it", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-11T06:00:00Z"), toFake: ["Date"] });
    for (const canEdit of [false, true]) {
      // Monday 14 Dec 02:00 in Kolkata is still Sunday in Paris.
      await open({ days: [1], time: "02:00" }, canEdit);
      expect(screen.getByText("= 13 Dec, 21:30 your time")).toBeTruthy();
      cleanup();
    }
  });

  it("no zone saved: the time is in UTC, with the viewer's own", async () => {
    await open({ days: [1], time: "18:30" }, false, "Asia/Kolkata", { zone: "UTC", zoneSet: false, zoneUsable: true });
    expect(screen.getByText("The Planner dates the posts it plans on Monday at 18:30 UTC.")).toBeTruthy();
    expect(screen.getByText(/^= .*00:00 your time$/)).toBeTruthy();
  });

  it("a zone this browser can't use is still named, with no second time worked out", async () => {
    await open({ days: [1], time: "18:30" }, false, "Europe/Paris", { zone: "Mars/Olympus", zoneSet: true, zoneUsable: false });
    expect(screen.getByText("The Planner dates the posts it plans on Monday at 18:30 Olympus time.")).toBeTruthy();
    expect(screen.queryByText(/your time/)).toBeNull();
  });

  it("channel defaults: the usual days at 09:00, and no control", async () => {
    const c = await open(null, false);
    expect(screen.getByText("No days chosen, so the Planner dates posts on each channel's usual days at 09:00 Kolkata time.")).toBeTruthy();
    expect(c.querySelectorAll("input, button, select, fieldset")).toHaveLength(0);
  });

  it("an editor keeps the days, the time and one hint beside it", async () => {
    const c = await open({ days: [1, 3], time: "18:30" }, true);
    expect(c.querySelectorAll("input")).toHaveLength(8);
    expect(screen.getAllByText(/your time$/)).toHaveLength(1);
  });
});

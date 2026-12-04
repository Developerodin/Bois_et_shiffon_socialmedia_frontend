import { afterEach, describe, expect, it, vi } from "vitest";
import { reelsApi } from "@/components/reels/api";

/** The reel page's send (Approve on a reel awaiting approval) carries the planned date the page read: the server's token. */
describe("reelsApi.send", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("sends seenScheduledFor, a date or null (no date), never leaving it out", async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ videoUrl: "u", downloadUrl: "d" }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    await reelsApi.send("w", "b", "i", 3, "2026-12-20T09:00:00.000Z");
    await reelsApi.send("w", "b", "i", 3, null);
    expect(bodies).toEqual([
      { action: "send", version: 3, how: "download", seenScheduledFor: "2026-12-20T09:00:00.000Z" },
      { action: "send", version: 3, how: "download", seenScheduledFor: null },
    ]);
  });
});

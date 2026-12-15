import fs from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eventsUrl, fetchEvents, type AgentEvent } from "@/components/agents/api";
import { ActivityLine } from "@/components/workspace/activity-strip";

const event = (id: string, agentKey: string, message: string): AgentEvent => ({ id, runId: "r", agentKey, createdAt: new Date().toISOString(), level: "INFO", message, entityType: null, entityId: null });
const line = (events: AgentEvent[] | null, failed = false) => renderToStaticMarkup(<ActivityLine events={events} failed={failed} fmt={() => "Tue 15 Dec, 10:00"} />);

describe("activity strip", () => {
  it("keeps one height whether it is loading, empty, failed or full", () => {
    for (const html of [line(null), line([]), line(null, true), line([event("1", "scout", "Read 4 sources")])]) expect(html).toMatch(/^<section[^>]*class="[^"]*\bh-10 shrink-0/);
  });
  it("says which of those it is, and never calls a failed load empty", () => {
    expect(line(null)).toContain("Loading the latest activity");
    expect(line([])).toContain("No activity yet");
    expect(line(null, true)).not.toContain("No activity yet");
  });
  it("names the sidebar agent, shows only the newest under lg, and escapes the message", () => {
    const html = line([event("2", "scout", "<b>hi</b>"), event("1", "systems-check", "ok")]);
    expect(html).toContain(">Wave</span>");
    expect(html).toContain(">Systems check agent</span>");
    expect(html).toContain("&lt;b&gt;hi");
    expect(html.match(/hidden lg:block/g)).toHaveLength(1);
    expect(html).not.toContain("aria-live");
  });
  it("is mounted, and so asks for anything, only for roles that read agents", () => {
    expect(fs.readFileSync("components/workspace/workspace.tsx", "utf8").match(/.*<ActivityStrip.*/g)?.map((l) => l.trim())).toEqual(["{canAgents && <ActivityStrip base={base} />}"]);
  });
});

describe("agent events requests", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reads the strip's few, while the log still reads 100", async () => {
    expect(eventsUrl("/b", 3)).toBe("/b/agent-events?limit=3");
    const fetch = vi.fn<(url: unknown) => Promise<Response>>(async () => new Response('{"events":[]}', { headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetch);
    await fetchEvents("w", "b", null);
    expect(String(fetch.mock.calls[0][0])).toContain("limit=100");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgentSummary } from "@/components/agents/api";
import { FeedItem } from "@/components/agents/feed-item";
import { feedCue } from "@/components/workspace/workspace";

describe("FeedItem", () => {
  const run = <button type="button" aria-label="Run Scout">r</button>;

  it("shows the mark, the agent and its status, with Run beside the open button, never inside it", () => {
    const html = renderToStaticMarkup(<FeedItem agent="wave" meta="Wave · Scout" title="Done" onOpen={() => {}} cue="Review" trailing={run} />);
    expect(html).toContain("wave.svg");
    const [open, ...rest] = html.match(/<button.*?<\/button>/g)!;
    expect(open.replace(/<[^>]*>/g, "")).toBe("Wave · Scout, Done, Review");
    expect(rest).toEqual(['<button type="button" aria-label="Run Scout">r</button>']);
    expect(html).not.toContain("<a ");
  });
  it("has nothing to press for an agent still to come", () => {
    expect(renderToStaticMarkup(<FeedItem agent="echo" meta="Echo" title="Communication" trailing="Soon" />)).not.toMatch(/<button|<a /);
  });
  it("draws a plain icon for an agent the sidebar has no name for", () => {
    expect(renderToStaticMarkup(<FeedItem agent={null} meta="New one" title="Done" />)).not.toContain(".svg");
  });
});

describe("feedCue", () => {
  const agent = (key: string, status: "RUNNING" | "FAILED" | "SUCCEEDED" | null): AgentSummary => ({ key, name: key, description: "", enabled: true, lastRun: status && { id: "r", status, startedAt: null, finishedAt: null } });
  const reports = { seo: { score: 1, summary: "", findings: [], metrics: {}, createdAt: "" }, geo: null };
  const docs = (drafted: boolean) => ({ docs: [{ latest: drafted ? {} : null }] }) as unknown as Parameters<typeof feedCue>[3];

  it("says Review for a result, also while the agent runs again or after that run failed", () => {
    for (const status of ["RUNNING", "FAILED", "SUCCEEDED", null] as const) {
      expect(feedCue("seo", agent("seo", status), reports, null)).toBe("Review");
      expect(feedCue("research", agent("research", status), null, docs(true))).toBe("Review");
    }
    expect(feedCue("scout", agent("scout", "SUCCEEDED"), reports, docs(true))).toBe("Review");
  });
  it("says Explore when there is nothing to look at yet", () => {
    expect(feedCue("geo", agent("geo", null), reports, null)).toBe("Explore");
    expect(feedCue("research", agent("research", "FAILED"), null, docs(false))).toBe("Explore");
    expect(feedCue("scout", agent("scout", null), reports, docs(true))).toBe("Explore");
  });
});

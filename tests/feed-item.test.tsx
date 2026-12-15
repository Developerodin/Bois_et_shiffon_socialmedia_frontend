import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FeedItem } from "@/components/agents/feed-item";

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

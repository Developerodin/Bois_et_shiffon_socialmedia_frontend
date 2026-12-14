import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NAV } from "@/lib/nav";
import { peekCrumb } from "@/lib/workspace-view";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");
const byId = (id: string) => NAV.find((e) => e.id === id)!;

describe("one name per agent and page", () => {
  it("names the calendar Content calendar everywhere", () => {
    expect(byId("calendar").label).toBe("Content calendar");
    // Wave, labelled Content calendar, opens Social & Content (the channels), each channel its Content calendar.
    expect(byId("wave").role).toBe("Content calendar");
    expect(peekCrumb({ kind: "content", id: "p1" })).toBe("Review post");
  });
  it("gives the built agents the role name the Overview shows", () => {
    expect(byId("drift").role).toBe("Competitors");
    expect(byId("surge").role).toBe("Growth report");
    expect(byId("pace").role).toBe("Performance report");
  });
  it("calls Competitors a page, not a panel, now it has one", () => {
    const ws = read("components/workspace/workspace.tsx");
    expect(ws).not.toContain("Competitors panel");
    expect(ws).toContain('Competitors page</Link>');
    expect(read("app/(shell)/page.tsx")).toContain("competitorsRedirect(");
  });
  it("gives the content calendar its own page, titled Content calendar, and no panel on the Overview", () => {
    expect(read("components/workspace/workspace.tsx")).not.toContain("<ContentPanel");
    expect(read("app/(shell)/calendar/page.tsx")).toContain('title="Content calendar"');
    expect(read("app/(shell)/page.tsx")).toContain("calendarRedirect(params)");
  });
  it("keeps Echo pointing at Connections", () => {
    expect(byId("echo").href).toBe("/settings?tab=connections");
  });
  it("links Products and All documents from the Overview's Context panel, now they are off the sidebar", () => {
    const ws = read("components/workspace/workspace.tsx");
    const pane = ws.slice(ws.indexOf("function ContextPane("), ws.indexOf("/* ───────────── Centre: home"));
    expect(pane).toMatch(/<Link href="\/products"[^>]*>\s*Products\s*<\/Link>/);
    expect(pane).toMatch(/<Link href="\/context"[^>]*>\s*All documents\s*<\/Link>/);
    // All documents sits in the Documents section, so it shows under the same rule (show.docs, agents.read).
    const docs = pane.slice(pane.indexOf('aria-labelledby="docs-h"'), pane.indexOf('aria-labelledby="comp-h"'));
    expect(docs).toContain("All documents");
  });
  it("never says Scout in visible copy", () => {
    expect(read("components/workspace/workspace.tsx")).not.toContain("Scout reads");
  });
});

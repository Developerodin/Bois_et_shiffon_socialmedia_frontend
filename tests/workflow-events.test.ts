import { describe, expect, it } from "vitest";
import { feedLines, friendlyLine, mergeFeedLines, runningStage } from "@/lib/workflow-events";
import type { AgentEvent } from "@/components/agents/api";
import type { WorkflowView } from "@/shared";

describe("friendlyLine: each known event in plain words", () => {
  it.each([
    ["Opportunities started", "Started work"],
    ["Planner started", "Started work"],
    ["Brief writer started", "Started work"],
    ["Creator started", "Started work"],
    ["Quality check started", "Started work"],
    ["Creator finished", "Finished"],
    ["Looking for seasonal moments, trends and customer questions", "Looking for seasonal moments, trends and customer questions"],
    ["Recommend: Oak chair care", "Recommended “Oak chair care”"],
    ["Hold: Oak chair care", "Kept “Oak chair care” for later"],
    ["Reject: Oak chair care", "Passed on “Oak chair care”"],
    ["3 new idea(s), 1 refreshed", "Found 3 new ideas, 1 refreshed"],
    ["1 new idea(s), 0 refreshed", "Found 1 new idea"],
    ["Planning 2 idea(s)", "Planning 2 ideas"],
    ["Planning 1 idea(s) and 2 campaign(s) or priorities", "Planning 1 idea with 2 campaigns or priorities"],
    ["Planned instagram post (no free slot in 30 days): Oak chair care", "Planned “Oak chair care” for Instagram post, no free date in the next 30 days"],
    ["2 post(s) cancelled: their idea was snoozed, dismissed or archived while planning", "Cancelled 2 posts: their ideas were snoozed, dismissed or archived while planning"],
    ["1 post(s) cancelled: their idea was snoozed, dismissed or archived while planning", "Cancelled 1 post: its idea was snoozed, dismissed or archived while planning"],
    ["Nothing to plan: the ideas were snoozed, dismissed or archived while planning", "Nothing to plan: the ideas were snoozed, dismissed or archived while planning"],
    ["Brief ready: Oak chair care", "Wrote the brief for “Oak chair care”"],
    ["Drafted v1: Oak chair care", "Wrote the draft for “Oak chair care”"],
    ["Revised v2 (now about Oak table): Oak chair care", "Revised the draft for “Oak chair care”"],
    ["Wrote story v1: Oak chair care", "Wrote the story for “Oak chair care”"],
    ["Revised story v2: Oak chair care", "Revised the story for “Oak chair care”"],
    ["Wrote story, preparing its clips: Oak chair care", "Wrote the story for “Oak chair care”, preparing its clips"],
    ["Ready for approval (v1, 0 notes): Oak chair care", "Checked “Oak chair care”: ready for approval"],
    ["Ready for approval, with notes (v1, 2 notes): Oak chair care", "Checked “Oak chair care”: ready, with 2 notes"],
    ["Ready for approval, with notes (v1, 1 note): Oak chair care", "Checked “Oak chair care”: ready, with 1 note"],
    ["Needs fixes (v1, 3 notes): Oak chair care", "Checked “Oak chair care”: needs fixes"],
    ["Analysing business context", "Analysing business context"],
    ["Reading the product catalogue", "Reading the product catalogue"],
    ["Evaluating content opportunities", "Evaluating content opportunities"],
    ["Writing the instagram post: Oak chair care", "Writing the Instagram post for “Oak chair care”"],
    ["Revising the pinterest pin: Oak chair care", "Revising the Pinterest Pin for “Oak chair care”"],
    ["Checking product claims: Oak chair care", "Checking product claims for “Oak chair care”"],
    ["Checking the draft: Oak chair care", "Checking “Oak chair care”"],
    ["Checking campaigns and priorities", "Checking campaigns and priorities"],
    ["Reading the chosen products", "Reading the chosen products"],
    ["Finding free dates on the calendar", "Finding free dates on the calendar"],
    ["Writing a brief: Oak chair care", "Writing the brief for “Oak chair care”"],
  ])("%s", (message, line) => {
    expect(friendlyLine(message)).toBe(line);
  });

  it("names the channel and the day of a planned post", () => {
    expect(friendlyLine("Planned instagram post for 2026-12-03: Oak chair care")).toMatch(/^Planned “Oak chair care” for Instagram post, (3 Dec|Dec 3)$/);
  });

  it("shows nothing for anything it doesn't know, and never error text", () => {
    for (const m of [
      "Attempt failed, will retry: OpenAI 500: { \"error\": \"boom\" }",
      "Failed: TypeError: cannot read x",
      "Stopped. Out of AI credits.",
      "Story not saved (render failed: 502): Oak chair care",
      "Creator queued (manual)",
      "Skipped (someone changed it while I was writing): Oak chair care",
      "The workflow was cancelled: stopping",
      "Recommend:", // no title
      "Writing a brief:", // no title
      "",
    ]) expect(friendlyLine(m), m).toBeNull();
  });

  it("reads only known channels as one: anything else after 'the' or 'Planned' shows nothing", () => {
    expect(friendlyLine("Revising the instagram story: Oak chair care")).toBe("Revising the Instagram story for “Oak chair care”");
    expect(friendlyLine("Writing the youtube video: Oak chair care")).toBe("Writing the YouTube video for “Oak chair care”");
    expect(friendlyLine("Planned x post (no free slot in 30 days): Oak chair care")).toBe("Planned “Oak chair care” for X, no free date in the next 30 days");
    for (const m of [
      "Revising the brief: Oak chair care",
      "Writing the brief: Oak chair care",
      "Planned brief for 2026-12-03: Oak chair care",
      "Planned something else (no free slot in 30 days): Oak chair care",
    ]) expect(friendlyLine(m), m).toBeNull();
  });

  it("cuts a long title and collapses its whitespace", () => {
    const line = friendlyLine(`Brief ready: ${"Oak   chair\n".repeat(20)}`)!;
    expect(line).not.toMatch(/\s{2}|\n/);
    expect(line.length).toBeLessThan(100);
    expect(line).toMatch(/…”$/);
  });
});

const ev = (id: number, message: string, level: AgentEvent["level"] = "SUCCESS"): AgentEvent => ({
  id: String(id), runId: "r1", agentKey: "creator", createdAt: new Date(Date.UTC(2026, 10, 30, 12, id)).toISOString(), level, message, entityType: null, entityId: null,
});

describe("the Creator's lines name every channel as a post", () => {
  it.each([
    ["instagram post", "Instagram post"], ["instagram carousel", "Instagram carousel"], ["instagram reel", "Instagram Reel"], ["instagram story", "Instagram story"],
    ["facebook post", "Facebook post"], ["pinterest pin", "Pinterest Pin"], ["threads post", "Threads post"], ["linkedin post", "LinkedIn post"], ["x post", "X post"], ["youtube video", "YouTube video"],
  ])("%s", (logged, noun) => {
    expect(friendlyLine(`Writing the ${logged}: Oak`)).toBe(`Writing the ${noun} for “Oak”`);
    expect(friendlyLine(`Revising the ${logged}: Oak`)).toBe(`Revising the ${noun} for “Oak”`);
  });
});

describe("feedLines", () => {
  it("keeps the latest three known lines, oldest first, keyed by event id", () => {
    const lines = feedLines([ev(1, "Creator started", "INFO"), ev(2, "Drafted v1: A"), ev(3, "Attempt failed, will retry: boom", "WARN"), ev(4, "Drafted v1: B"), ev(5, "Drafted v1: C")]);
    expect(lines.map((l) => l.id)).toEqual(["2", "4", "5"]);
    expect(lines[2]).toEqual({ id: "5", at: ev(5, "").createdAt, text: "Wrote the draft for “C”" });
  });

  it("drops ERROR events even when their text looks known", () => {
    expect(feedLines([ev(1, "Brief ready: A", "ERROR")])).toEqual([]);
  });

  it("is empty with no events", () => {
    expect(feedLines([])).toEqual([]);
  });
});

describe("mergeFeedLines: polls with an after cursor", () => {
  const all = [ev(1, "Drafted v1: A"), ev(2, "Drafted v1: B"), ev(3, "Attempt failed, will retry: boom", "WARN"), ev(4, "Drafted v1: C"), ev(5, "Drafted v1: D")];

  it("adds only the new events' lines, keeping order and FEED_MAX", () => {
    const kept = mergeFeedLines([], all.slice(0, 3));
    expect(kept.map((l) => l.id)).toEqual(["1", "2"]);
    expect(mergeFeedLines(kept, all.slice(3)).map((l) => l.id)).toEqual(["2", "4", "5"]);
  });

  it("a full resend (a server that ignores after) changes nothing", () => {
    const kept = mergeFeedLines([], all);
    expect(mergeFeedLines(kept, all)).toEqual(kept);
  });

  it("orders by event id, not by arrival", () => {
    expect(mergeFeedLines(feedLines([ev(10, "Drafted v1: X")]), [ev(9, "Drafted v1: W")]).map((l) => l.id)).toEqual(["9", "10"]);
  });

  it("no new events keeps the lines", () => {
    const kept = mergeFeedLines([], all);
    expect(mergeFeedLines(kept, [])).toEqual(kept);
  });
});

describe("the post limit", () => {
  const limit = "The workflow's 30-post limit is reached: the posts left were not planned";
  it("is told when it falls between one post's accounts, and stays out of the feed otherwise", () => {
    expect(friendlyLine(`${limit}. "Oak week" is planned for 2 of its 3 destinations`)).toBe("Post limit reached: \u201cOak week\u201d is planned for 2 of its 3 accounts, and the posts after it aren't planned");
    expect(friendlyLine(limit)).toBeNull();
  });
});

describe("runningStage", () => {
  const view = (stages: WorkflowView["stages"]) => ({ stages }) as WorkflowView;
  it("is the first running stage with a run", () => {
    expect(runningStage(view([
      { stage: "brief", state: "completed", runId: "a" },
      { stage: "creator", state: "running", runId: "b" },
      { stage: "quality", state: "running", runId: "c" },
    ]))).toEqual({ stage: "creator", runId: "b" });
  });
  it("is null when a stage is only queued, or nothing runs", () => {
    expect(runningStage(view([{ stage: "creator", state: "queued", runId: "b" }]))).toBeNull();
    expect(runningStage(view([{ stage: "creator", state: "completed", runId: "b" }]))).toBeNull();
  });
});

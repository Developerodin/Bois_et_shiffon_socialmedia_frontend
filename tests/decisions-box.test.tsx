import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DecisionsList, nextDecisions } from "@/components/workspace/decisions-box";

const now = new Date("2026-12-15T12:00:00Z");
const post = (id: string, status: string, scheduledFor: string | null = null) => ({ id, title: id, status, scheduledFor, publishIssue: null, latest: null });
const idea = { status: "NEW" as const, decision: "RECOMMEND" as const };
const ALL = ["content.approve", "content.create"];
const decide = (over: Partial<Parameters<typeof nextDecisions>[0]>) => nextDecisions({ posts: null, tasks: null, ideas: null, perms: ALL, tasksOn: true, isAside: () => false, now, ...over });
const keys = (over: Parameters<typeof decide>[0]) => decide(over).map((d) => d.key);

describe("next decisions", () => {
  it("lists posts to approve only for people who approve", () => {
    const posts = [post("a", "AWAITING_APPROVAL", "2026-12-20T09:00:00Z")];
    expect(decide({ posts })).toMatchObject([{ key: "post-a", why: "Post waiting for approval", open: { view: { kind: "content", id: "a" } } }]);
    expect(keys({ posts, perms: ["content.create"] })).toEqual([]);
  });
  it("lists tasks only with the flag and tasks.read, even when their list is already loaded", () => {
    const tasks = [{ id: "t", title: "Check the page" }];
    expect(decide({ tasks })).toMatchObject([{ key: "task-t", open: { view: { kind: "task", id: "t" } } }]);
    expect(keys({ tasks, tasksOn: false })).toEqual([]);
  });
  it("counts new recommended ideas, only for people who decide on them", () => {
    const ideas = [idea, idea, { ...idea, decision: "HOLD" as const }, { ...idea, status: "PLANNED" as const }];
    expect(decide({ ideas })).toMatchObject([{ key: "ideas", why: "2 recommended", open: { panel: "ideas" } }]);
    expect(keys({ ideas, perms: ["content.approve"] })).toEqual([]);
  });
  it("shows at most three, the soonest post first and undated ones last, each post once", () => {
    const posts = [post("undated", "AWAITING_APPROVAL"), post("late", "AWAITING_APPROVAL", "2026-12-18T09:00:00Z"), post("overdue", "AWAITING_APPROVAL", "2026-12-14T09:00:00Z")];
    expect(keys({ posts, tasks: [{ id: "t", title: "T" }], ideas: [idea] })).toEqual(["post-overdue", "post-late", "post-undated"]);
    expect(keys({ posts: [posts[2]], tasks: [{ id: "t", title: "T" }], ideas: [idea] })).toEqual(["post-overdue", "task-t", "ideas"]);
  });
  it("keeps blocked and overdue posts for everyone, as Today does", () => {
    expect(decide({ posts: [post("b", "BLOCKED"), post("o", "AWAITING_APPROVAL", "2026-12-14T09:00:00Z")], perms: [] }).map((d) => d.why)).toEqual(["Post stuck on a problem", "Post past its date"]);
  });
  it("leaves out each kind set aside in Today, and only that kind", () => {
    const posts = [post("a", "AWAITING_APPROVAL", "2026-12-20T09:00:00Z"), post("b", "BLOCKED"), post("o", "APPROVED", "2026-12-14T09:00:00Z")];
    const left = (id: string) => nextDecisions({ posts, tasks: null, ideas: [idea], perms: ALL, tasksOn: true, isAside: (x) => x === id, now }).map((d) => d.key);
    expect(left("none")).toEqual(["post-a", "post-b", "post-o"]);
    expect(left("approve")).toEqual(["post-b", "post-o", "ideas"]);
    expect(left("need-blocked")).toEqual(["post-a", "post-o", "ideas"]);
    expect(left("need-overdue")).toEqual(["post-a", "post-b", "ideas"]);
    expect(keys({ ideas: [idea], isAside: (x) => x === "ideas" })).toEqual([]);
  });
  it("draws nothing at all when nothing waits", () => {
    const draw = (decisions: ReturnType<typeof decide>) => renderToStaticMarkup(<DecisionsList decisions={decisions} onOpen={() => {}} onShowPanel={() => {}} />);
    expect(draw(decide({}))).toBe("");
    expect(draw(decide({ ideas: [idea] }))).toContain("Your next decisions");
  });
});

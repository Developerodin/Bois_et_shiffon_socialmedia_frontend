import { describe, expect, it } from "vitest";
import { invitationEnds, lastActiveLabel, ownRoleChange, PEER_PROJECT_ROLE, projectRoleRefusal, SELF_PROJECT_ROLE } from "@/components/settings/people";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const SINCE = "2026-12-08T09:00:00.000Z";

describe("lastActiveLabel", () => {
  it("a record reads as time ago", () => {
    expect(lastActiveLabel({ lastActiveAt: "2026-12-08T09:00:00Z", joinedAt: "2026-01-01T00:00:00Z" }, SINCE, NOW)).toBe("Active 3 h ago");
    expect(lastActiveLabel({ lastActiveAt: "2026-12-08T11:59:40Z", joinedAt: "2026-01-01T00:00:00Z" }, SINCE, NOW)).toBe("Active just now");
  });
  it("no record: Not recorded yet before recording started, Never after", () => {
    expect(lastActiveLabel({ lastActiveAt: null, joinedAt: "2026-11-01T00:00:00Z" }, SINCE, NOW)).toBe("Not recorded yet");
    expect(lastActiveLabel({ lastActiveAt: null, joinedAt: "2026-12-08T10:00:00Z" }, SINCE, NOW)).toBe("Never");
    expect(lastActiveLabel({ lastActiveAt: null, joinedAt: "2026-12-08T10:00:00Z" }, null, NOW)).toBe("Not recorded yet");
  });
});

describe("invitationEnds", () => {
  const d = (iso: string) => iso.slice(0, 10);
  const base = { expiresAt: "2026-12-12T00:00:00Z", acceptedAt: null, revokedAt: null };
  it("says what ended the link and when", () => {
    expect(invitationEnds({ ...base, status: "PENDING" }, d)).toBe("Expires 2026-12-12");
    expect(invitationEnds({ ...base, status: "EXPIRED" }, d)).toBe("Expired 2026-12-12");
    expect(invitationEnds({ ...base, status: "ACCEPTED", acceptedAt: "2026-11-28T00:00:00Z" }, d)).toBe("Accepted 2026-11-28");
    expect(invitationEnds({ ...base, status: "REVOKED", revokedAt: "2026-12-03T00:00:00Z" }, d)).toBe("Revoked 2026-12-03");
    expect(invitationEnds({ ...base, status: "REPLACED", revokedAt: "2026-12-03T00:00:00Z" }, d)).toBe("Replaced 2026-12-03");
  });
});

describe("projectRoleRefusal (mirror of the server's rule)", () => {
  const projectKeys = new Set(["brand.read", "content.create", "content.approve", "project.members.manage", "tasks.read"]);
  const lead = new Set(["brand.read", "content.create", "project.members.manage", "tasks.read"]);
  const none = new Set<string>();
  const ask = (target: string[], extra: Partial<Parameters<typeof projectRoleRefusal>[0]> = {}) =>
    projectRoleRefusal({ self: false, wsPerms: none, projectPerms: lead, projectKeys, target, ...extra });
  it("workspace owners and project managers through the workspace: always allowed", () => {
    expect(ask([...lead, "content.approve"], { wsPerms: new Set(["workspace.manage"]) })).toBeNull();
    expect(ask([...lead, "content.approve"], { wsPerms: new Set(["project.members.manage"]) })).toBeNull();
  });
  it("a strict subset: allowed", () => expect(ask(["brand.read", "tasks.read"])).toBeNull());
  it("equal: refused", () => expect(ask([...lead])).toBe(PEER_PROJECT_ROLE));
  it("stronger: refused", () => expect(ask([...lead, "content.approve"])).toBe(PEER_PROJECT_ROLE));
  it("incomparable: refused", () => expect(ask(["brand.read", "content.approve"])).toBe(PEER_PROJECT_ROLE));
  it("workspace-only keys don't count toward the actor's", () =>
    expect(ask([...lead], { projectPerms: new Set([...lead, "members.read"]) })).toBe(PEER_PROJECT_ROLE));
  it("the client key restricts and gives nothing: it counts on neither side", () => {
    const keys = new Set([...projectKeys, "content.approveAsClient"]);
    // A Client reviewer's role is weaker than the lead's although the lead doesn't hold the client key.
    expect(ask(["brand.read", "tasks.read", "content.approveAsClient"], { projectKeys: keys })).toBeNull();
    // Holding only the client key more than the target is not outranking it.
    expect(ask([...lead], { projectKeys: keys, projectPerms: new Set([...lead, "content.approveAsClient"]) })).toBe(PEER_PROJECT_ROLE);
  });
  it("your own grant: refused first", () => expect(ask([], { self: true, wsPerms: new Set(["workspace.manage"]) })).toBe(SELF_PROJECT_ROLE));
});

describe("ownRoleChange", () => {
  it("an Owner may step down to a lower role, and only that", () => {
    expect(ownRoleChange("owner", "admin")).toBe("stepDown");
    expect(ownRoleChange("owner", "member")).toBe("stepDown");
    expect(ownRoleChange("owner", "owner")).toBe("refused");
    // No target yet (is the own row's select enabled?): only an Owner's.
    expect(ownRoleChange("owner", undefined)).toBe("stepDown");
    expect(ownRoleChange("admin", undefined)).toBe("refused");
  });
  it("anyone else can't change their own role", () => {
    expect(ownRoleChange("admin", "member")).toBe("refused");
    expect(ownRoleChange("member", "owner")).toBe("refused");
    expect(ownRoleChange(null, "member")).toBe("refused");
  });
});

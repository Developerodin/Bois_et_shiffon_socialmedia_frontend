import { describe, expect, it } from "vitest";
import { alsoNeeds, cantGiveReason, MODULE_LABELS, permissionDiff, permissionVerb, roleSummary } from "@/components/settings/permission-groups";
import { PERMISSIONS } from "@/shared";

describe("module labels", () => {
  it("every category in the catalogue has a label", () => {
    const missing = [...new Set(PERMISSIONS.map(([, category]) => category))].filter((c) => !MODULE_LABELS[c]);
    expect(missing).toEqual([]);
  });
});

describe("roleSummary", () => {
  it("lists the verbs a role holds per module, leaving out modules with none", () => {
    expect(roleSummary(["content.create", "content.download", "tasks.read"])).toEqual([
      { category: "content", label: "Content", text: "create, download" },
      { category: "tasks", label: "Tasks", text: "read" },
    ]);
  });

  it("a module with every key says All; the client key, which staff roles never hold, isn't needed for it and is named when held", () => {
    const content = PERMISSIONS.filter(([, c]) => c === "content").map(([k]) => k);
    expect(roleSummary(content.filter((k) => k !== "content.approveAsClient"))).toEqual([{ category: "content", label: "Content", text: "All" }]);
    expect(roleSummary(content)).toEqual([{ category: "content", label: "Content", text: "All, approve as client" }]);
    expect(roleSummary(["content.create", "content.approveAsClient"])).toEqual([{ category: "content", label: "Content", text: "create, approve as client" }]);
  });

  it("ignores unknown keys", () => {
    expect(roleSummary(["nope.read"])).toEqual([]);
  });

  it("verbs read as words", () => {
    expect(permissionVerb("content.approveDateChange")).toBe("approve date change");
    expect(permissionVerb("project.members.manage")).toBe("members manage");
  });
});

describe("cantGiveReason", () => {
  it("an owner (workspace.manage) can give anything", () => {
    expect(PERMISSIONS.map(([k]) => cantGiveReason(k, new Set(["workspace.manage"]))).filter(Boolean)).toEqual([]);
  });
  it("others can't give ownership powers or keys they don't hold", () => {
    const mine = new Set(["roles.manage", "content.create"]);
    expect(cantGiveReason("workspace.manage", mine)).toBe("Only someone who manages the workspace can give or take this away");
    expect(cantGiveReason("content.approve", mine)).toBe("You don't have this permission yourself");
    expect(cantGiveReason("content.create", mine)).toBeNull();
  });
  it("the client key needs no holding: anyone editing a role can give it", () => {
    expect(cantGiveReason("content.approveAsClient", new Set(["roles.manage"]))).toBeNull();
  });
});

describe("alsoNeeds", () => {
  it("hints the module's read key when it exists and isn't ticked", () => {
    expect(alsoNeeds("tasks.manage", new Set(["tasks.manage"]))).toBe(`Also needs: ${PERMISSIONS.find(([k]) => k === "tasks.read")![2]}`);
    expect(alsoNeeds("tasks.manage", new Set(["tasks.manage", "tasks.read"]))).toBeNull();
  });
  it("no hint for read keys, unticked keys, or modules without a read key", () => {
    expect(alsoNeeds("tasks.read", new Set(["tasks.read"]))).toBeNull();
    expect(alsoNeeds("tasks.manage", new Set())).toBeNull();
    expect(alsoNeeds("content.create", new Set(["content.create"]))).toBeNull();
  });
  it("every hint over the catalogue names a real read key and never ticks anything", () => {
    for (const [key] of PERMISSIONS) {
      const selected = new Set<string>([key]);
      const hint = alsoNeeds(key, selected);
      if (hint) expect(PERMISSIONS.some(([k, , d]) => k.endsWith(".read") && hint === `Also needs: ${d}`)).toBe(true);
      expect([...selected]).toEqual([key]);
    }
  });
});

describe("permissionDiff", () => {
  it("added and removed by module", () => {
    expect(permissionDiff(["content.create", "tasks.read"], ["content.create", "content.approve"])).toEqual([
      { category: "content", label: "Content", added: ["approve"], removed: [] },
      { category: "tasks", label: "Tasks", added: [], removed: ["read"] },
    ]);
    expect(permissionDiff(["content.create"], ["content.create"])).toEqual([]);
  });
});

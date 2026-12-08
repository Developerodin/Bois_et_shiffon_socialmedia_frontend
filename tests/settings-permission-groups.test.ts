import { describe, expect, it } from "vitest";
import { MODULE_LABELS, permissionVerb, roleSummary } from "@/components/settings/permission-groups";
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

  it("a module with every key says All", () => {
    const content = PERMISSIONS.filter(([, c]) => c === "content").map(([k]) => k);
    expect(roleSummary(content)).toEqual([{ category: "content", label: "Content", text: "All" }]);
  });

  it("ignores unknown keys", () => {
    expect(roleSummary(["nope.read"])).toEqual([]);
  });

  it("verbs read as words", () => {
    expect(permissionVerb("content.approveDateChange")).toBe("approve date change");
    expect(permissionVerb("project.members.manage")).toBe("members manage");
  });
});

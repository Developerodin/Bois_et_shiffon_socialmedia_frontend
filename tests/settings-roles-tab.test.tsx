// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settingsApi, type Role } from "@/components/settings/api";
import { RolesTab } from "@/components/settings/roles-tab";

const held: Role = {
  id: "r1", slug: "lead", name: "Lead", description: null, isSystem: false, scope: "PROJECT",
  permissions: ["content.create"], memberCount: 1, peopleCount: 1, heldByMe: true, updatedAt: "2026-12-08T10:00:00.000Z",
};

function show(can: string[]) {
  render(<RolesTab workspaceId="w" can={new Set(can)} roles={{ state: { kind: "ready", data: [held] }, reload: () => {} }} />);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(settingsApi, "permissions").mockResolvedValue({ permissions: [] });
});
afterEach(cleanup);

describe("RolesTab, a role the viewer holds", () => {
  it("an owner (workspace.manage) may still edit it, as the server allows", () => {
    show(["roles.read", "roles.manage", "workspace.manage"]);
    expect(screen.getByRole("button", { name: "Edit Lead" })).toBeTruthy();
    expect(screen.queryByText("You hold this role, so you can't edit it.")).toBeNull();
  });

  it("anyone else with roles.manage sees why there is no Edit", () => {
    show(["roles.read", "roles.manage"]);
    expect(screen.queryByRole("button", { name: "Edit Lead" })).toBeNull();
    expect(screen.getByText("You hold this role, so you can't edit it.")).toBeTruthy();
  });

  it("without roles.manage: no Edit and no note", () => {
    show(["roles.read"]);
    expect(screen.queryByRole("button", { name: "Edit Lead" })).toBeNull();
    expect(screen.queryByText("You hold this role, so you can't edit it.")).toBeNull();
  });
});

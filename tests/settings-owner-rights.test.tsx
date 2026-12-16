// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ zones: { base: null, viewer: "UTC" } }) }));

import { settingsApi, type Member, type Role } from "@/components/settings/api";
import { InvitationsTab } from "@/components/settings/invitations-tab";
import { MembersTab } from "@/components/settings/members-tab";

const role = (slug: string, permissions: string[], isSystem = true): Role => ({
  id: slug, slug, name: slug[0]!.toUpperCase() + slug.slice(1), description: null, isSystem, scope: "WORKSPACE", permissions, memberCount: 1,
});
const ADMIN = ["members.read", "members.manage", "invitations.manage", "roles.read", "roles.manage"];
const ROLES = [role("owner", [...ADMIN, "workspace.manage"]), role("admin", ADMIN), role("member", []), role("co-owner", ["workspace.manage"], false)];
const member = (name: string, slug: string, isPrimaryOwner = false): Member => ({
  id: name, userId: name, name, email: `${name.toLowerCase()}@x.test`, status: "ACTIVE", role: { id: slug, name: slug, slug }, isPrimaryOwner, joinedAt: "2026-12-01T00:00:00Z", lastActiveAt: null,
});
const MEMBERS = [member("Prime", "owner", true), member("Olive", "owner"), member("Cora", "co-owner"), member("Ada", "admin"), member("Mel", "member")];

beforeEach(() => vi.restoreAllMocks());
afterEach(cleanup);

async function members(me: string, can: string[], roles = ROLES) {
  vi.spyOn(settingsApi, "members").mockResolvedValue({ members: MEMBERS, me, lastActiveSince: null } as never);
  render(<MembersTab workspaceId="w" can={new Set(can)} roles={roles} onRolesChanged={() => {}} />);
  // The table and the cards both render; the table's is enough.
  return within(await screen.findByRole("table"));
}
const options = (select: HTMLElement) => [...(select as HTMLSelectElement).options].map((o) => o.value);

describe("Members, what is offered matches the server", () => {
  it("an Admin can't change or remove someone who manages the workspace, and isn't offered roles that do", async () => {
    const t = await members("Ada", ADMIN);
    for (const name of ["Olive", "Cora"]) {
      const select = t.getByRole("combobox", { name: new RegExp(`^Role for ${name}: .+manages the workspace`) }) as HTMLSelectElement;
      expect(select.disabled).toBe(true);
      expect(t.queryByRole("button", { name: `Remove ${name}` })).toBeNull();
    }
    const mel = t.getByRole("combobox", { name: "Role for Mel" });
    expect((mel as HTMLSelectElement).disabled).toBe(false);
    expect(options(mel)).toEqual(["admin", "member"]);
    expect(t.getByRole("button", { name: "Remove Mel" })).toBeTruthy();
  });

  it("without the role list, an Owner is still out of reach", async () => {
    const t = await members("Ada", ADMIN.filter((k) => k !== "roles.read"), []);
    expect(t.queryByRole("button", { name: "Remove Olive" })).toBeNull();
    expect(t.getByRole("button", { name: "Remove Mel" })).toBeTruthy();
  });

  it("a co-owner changes and removes Owners, but not the primary one", async () => {
    const t = await members("Cora", [...ADMIN, "workspace.manage"]);
    const olive = t.getByRole("combobox", { name: "Role for Olive" });
    expect(options(olive)).toEqual(["owner", "admin", "member", "co-owner"]);
    expect(t.getByRole("button", { name: "Remove Olive" })).toBeTruthy();
    expect(t.queryByRole("combobox", { name: /Prime/ })).toBeNull();
    expect(t.queryByRole("button", { name: "Remove Prime" })).toBeNull();
    expect((t.getByRole("combobox", { name: /^Your role/ }) as HTMLSelectElement).disabled).toBe(true);
  });
});

describe("Invitations, the role choice", () => {
  async function choices(can: string[]) {
    vi.spyOn(settingsApi, "invitations").mockResolvedValue({ invitations: [], page: 1, pageSize: 50, total: 0, counts: { ALL: 0, PENDING: 0, ACCEPTED: 0, EXPIRED: 0, REVOKED: 0, REPLACED: 0 } });
    render(<InvitationsTab workspaceId="w" can={new Set(can)} roles={ROLES} />);
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    return options(await screen.findByLabelText("Role"));
  }
  it("says so when there is no role the inviter can give", async () => {
    vi.spyOn(settingsApi, "invitations").mockResolvedValue({ invitations: [], page: 1, pageSize: 50, total: 0, counts: { ALL: 0, PENDING: 0, ACCEPTED: 0, EXPIRED: 0, REVOKED: 0, REPLACED: 0 } });
    render(<InvitationsTab workspaceId="w" can={new Set(["invitations.manage"])} roles={[role("admin", ADMIN)]} />);
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    const why = await screen.findByText("There's no role you can give. Ask someone who manages members to invite them.");
    const send = screen.getByRole("button", { name: "Send invitation" }) as HTMLButtonElement;
    expect([send.disabled, send.getAttribute("aria-describedby")]).toEqual([true, why.id]);
    expect(screen.queryByLabelText("Role")).toBeNull();
  });

  it("offers only the roles the inviter can give", async () => {
    expect(await choices(ADMIN)).toEqual(["admin", "member"]);
    cleanup();
    expect(await choices([...ADMIN, "workspace.manage"])).toEqual(["owner", "admin", "member", "co-owner"]);
  });
});

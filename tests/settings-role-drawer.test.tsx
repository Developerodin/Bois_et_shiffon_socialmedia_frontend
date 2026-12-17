// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, settingsApi, type Permission, type Role } from "@/components/settings/api";
import { RoleDrawer } from "@/components/settings/role-drawer";
import { RolesTab } from "@/components/settings/roles-tab";

const CATALOG: Permission[] = [
  { key: "content.create", category: "content", description: "Create and edit briefs and drafts", scope: "PROJECT" },
  { key: "content.approve", category: "content", description: "Approve content for publishing", scope: "PROJECT" },
  { key: "tasks.read", category: "tasks", description: "See tasks and projects, and comment", scope: "PROJECT" },
  { key: "tasks.manage", category: "tasks", description: "Create tasks and edit your own", scope: "PROJECT" },
];

const role = (over: Partial<Role> = {}): Role => ({
  id: "r1", slug: "lead", name: "Lead", description: null, isSystem: false, scope: "PROJECT",
  permissions: ["content.create"], memberCount: 1, peopleCount: 1, heldByMe: false, updatedAt: "2026-12-08T10:00:00.000Z", ...over,
});

const CLIENT: Permission = { key: "content.approveAsClient", category: "content", description: "Approves as the client", scope: "PROJECT" };

function open(r: Role | null, mine = ["roles.manage", "content.create", "content.approve", "tasks.read", "tasks.manage"], catalog = CATALOG) {
  vi.spyOn(settingsApi, "myPermissions").mockResolvedValue({ permissions: mine });
  vi.spyOn(settingsApi, "roleHolders").mockResolvedValue({ total: 0 });
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<RoleDrawer workspaceId="w" role={r} catalog={{ kind: "ready", data: catalog }} onRetryCatalog={() => {}} canSeeHolders onClose={onClose} onSaved={onSaved} />);
  return { onClose, onSaved };
}

beforeEach(() => vi.restoreAllMocks());
afterEach(cleanup);

describe("RoleDrawer", () => {
  it("keys the editor can't give are disabled with the reason", async () => {
    open(role(), ["roles.manage", "content.create"]);
    const approve = await screen.findByLabelText(/Approve content for publishing/);
    expect((approve as HTMLInputElement).disabled).toBe(true);
    expect(approve.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.getElementById(approve.getAttribute("aria-describedby")!)!.textContent).toBe("You don't have this permission yourself");
  });

  it("a key the server keeps on the role (fixedPermissions) has no checkbox and is still sent on save", async () => {
    const update = vi.spyOn(settingsApi, "updateRole").mockResolvedValue({ role: role() });
    open(role({ isSystem: true, permissions: ["content.create", "content.approve"], fixedPermissions: ["content.approve"] }));
    await screen.findByLabelText(/Create and edit briefs and drafts/);
    expect(screen.queryByLabelText(/Approve content for publishing/)).toBeNull();
    // The module checkbox leaves the hidden key alone.
    fireEvent.click(screen.getByRole("checkbox", { name: "Content" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0]![2].permissions).toEqual(["content.approve"]);
  });

  it("a key the saved role already holds can be unticked and ticked back by an editor who doesn't hold it", async () => {
    // As the server: only keys being added need giving; keeping or removing one gives nothing to anyone.
    open(role({ permissions: ["content.create", "content.approve"] }), ["roles.manage", "content.create"]);
    const approve = (await screen.findByLabelText(/Approve content for publishing/)) as HTMLInputElement;
    expect(approve.disabled).toBe(false);
    fireEvent.click(approve);
    expect(approve.checked).toBe(false);
    expect(approve.disabled).toBe(false);
    // A key the role doesn't hold stays out of reach.
    expect((screen.getByLabelText(/Create tasks and edit your own/) as HTMLInputElement).disabled).toBe(true);
  });

  it("a key the server has switched off is greyed out with its reason, but a role that holds it can still drop it", async () => {
    const off = [...CATALOG, { ...CLIENT, off: "Client roles can't be set up yet." }];
    open(role(), undefined, off);
    const key = (await screen.findByLabelText(/Approves as the client/)) as HTMLInputElement;
    await waitFor(() => expect(key.disabled).toBe(true));
    expect(document.getElementById(key.getAttribute("aria-describedby")!)!.textContent).toContain("Client roles can't be set up yet.");
    cleanup();
    open(role({ permissions: ["content.create", CLIENT.key] }), undefined, off);
    expect(((await screen.findByLabelText(/Approves as the client/)) as HTMLInputElement).disabled).toBe(false);
  });

  it("the module checkbox says when it ticks only some of the module, and why it is off", async () => {
    open(role(), ["roles.manage", "content.create"]);
    const content = await screen.findByRole("checkbox", { name: "Content, the permissions you can give" });
    expect(content.getAttribute("aria-checked")).toBe("true");
    const tasks = screen.getByRole("checkbox", { name: "Tasks" }) as HTMLButtonElement;
    expect(tasks.disabled).toBe(true);
    expect(document.getElementById(tasks.getAttribute("aria-describedby")!)!.textContent).toBe("You don't have this permission yourself");
  });

  it("Escape with unsaved changes asks; Keep editing puts the focus back in the field", async () => {
    const { onClose } = open(role());
    const name = await screen.findByLabelText("Name");
    name.focus();
    fireEvent.change(name, { target: { value: "Lead 2" } });
    fireEvent.keyDown(name, { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Discard closes both, and the focus goes back to the role's Edit button", async () => {
    vi.spyOn(settingsApi, "permissions").mockResolvedValue({ permissions: CATALOG });
    vi.spyOn(settingsApi, "myPermissions").mockResolvedValue({ permissions: ["workspace.manage", "roles.manage"] });
    vi.spyOn(settingsApi, "roleHolders").mockResolvedValue({ total: 0 });
    render(<RolesTab workspaceId="w" can={new Set(["roles.read", "roles.manage", "workspace.manage"])} roles={{ state: { kind: "ready", data: [role()] }, reload: () => {} }} />);
    const edit = await screen.findByRole("button", { name: "Edit Lead" });
    edit.focus();
    fireEvent.click(edit);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Lead 2" } });
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: /^Discard/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(edit));
  });

  it("an editor who doesn't manage the workspace can't untick workspace.manage, nor clear it with the module checkbox", async () => {
    const manage: Permission = { key: "workspace.manage", category: "workspace", description: "Manage the workspace", scope: "WORKSPACE" };
    open(role({ scope: "WORKSPACE", permissions: ["workspace.manage"] }), ["roles.manage"], [...CATALOG, manage]);
    const key = (await screen.findByLabelText("Manage the workspace")) as HTMLInputElement;
    expect([key.checked, key.disabled]).toEqual([true, true]);
    expect((screen.getByRole("checkbox", { name: "Workspace" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    open(role({ scope: "WORKSPACE", permissions: ["workspace.manage"] }), ["roles.manage", "workspace.manage"], [...CATALOG, manage]);
    expect(((await screen.findByLabelText("Manage the workspace")) as HTMLInputElement).disabled).toBe(false);
  });

  it("the module checkbox never ticks or unticks the client key, and leaves it out of all / some / none", async () => {
    open(role({ permissions: [] }), ["workspace.manage"], [...CATALOG, CLIENT]);
    const content = await screen.findByRole("checkbox", { name: "Content" });
    const key = screen.getByLabelText("Approves as the client") as HTMLInputElement;
    fireEvent.click(content);
    expect(content.getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText(/Approve content for publishing/) as HTMLInputElement).checked).toBe(true);
    expect(key.checked).toBe(false);
    // Only its own checkbox ticks it; the module checkbox then clears the others and leaves it.
    fireEvent.click(key);
    fireEvent.click(content);
    expect(content.getAttribute("aria-checked")).toBe("false");
    expect(key.checked).toBe(true);
    expect((screen.getByLabelText(/Approve content for publishing/) as HTMLInputElement).checked).toBe(false);
  });

  it("someone who edits roles without holding the client key (nobody holds it) can tick it on a custom role", async () => {
    open(role(), ["roles.manage", "content.create"], [...CATALOG, CLIENT]);
    const key = (await screen.findByLabelText("Approves as the client")) as HTMLInputElement;
    expect(key.disabled).toBe(false);
    fireEvent.click(key);
    expect(key.checked).toBe(true);
  });

  it("ticking the client key on a project role people hold says, before the save, that they become clients", async () => {
    const line = "People with this role will become clients: their approvals count as the client's, and they stop seeing the team's tasks.";
    open(role({ peopleCount: 2 }), ["workspace.manage"], [...CATALOG, CLIENT]);
    fireEvent.click(await screen.findByLabelText("Approves as the client"));
    expect(screen.getByText(line)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Approves as the client"));
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    // Nobody holds it, or it is a workspace role (the key makes nobody a client there): no line.
    open(role({ peopleCount: 0 }), ["workspace.manage"], [...CATALOG, CLIENT]);
    fireEvent.click(await screen.findByLabelText("Approves as the client"));
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    open(role({ peopleCount: 2, scope: "WORKSPACE" }), ["workspace.manage"], [...CATALOG, CLIENT]);
    fireEvent.click(await screen.findByLabelText("Approves as the client"));
    expect(screen.queryByText(line)).toBeNull();
  });

  it("the selected count leaves out a key that has no checkbox", async () => {
    open(role({ isSystem: true, permissions: ["content.create", "content.approve", "content.approveAsClient"], fixedPermissions: ["content.approveAsClient"] }), ["workspace.manage"], [...CATALOG, CLIENT]);
    await screen.findByLabelText(/Create and edit briefs and drafts/);
    expect(screen.getByText("2 selected")).toBeTruthy();
  });

  it("a ticked key whose read key is unticked shows Also needs, and ticks nothing", async () => {
    open(role());
    fireEvent.click(await screen.findByLabelText(/Create tasks and edit your own/));
    expect(screen.getByText("Also needs: See tasks and projects, and comment")).toBeTruthy();
    expect((screen.getByLabelText(/See tasks and projects/) as HTMLInputElement).checked).toBe(false);
  });

  it("the module checkbox is mixed when some keys are ticked", async () => {
    open(role());
    const content = await screen.findByRole("checkbox", { name: "Content" });
    expect(content.getAttribute("aria-checked")).toBe("mixed");
    fireEvent.click(content);
    expect(content.getAttribute("aria-checked")).toBe("true");
  });

  it("the module checkbox counts only keys the editor can give, so it toggles both ways", async () => {
    open(role({ permissions: [] }), ["roles.manage", "content.create"]);
    const content = await screen.findByRole("checkbox", { name: "Content, the permissions you can give" });
    fireEvent.click(content);
    expect(content.getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText(/Approve content/) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(content);
    expect(content.getAttribute("aria-checked")).toBe("false");
  });

  it("Enter in the permission search doesn't save", async () => {
    const update = vi.spyOn(settingsApi, "updateRole").mockResolvedValue({ role: role() });
    const { onClose } = open(role());
    const search = await screen.findByRole("searchbox", { name: "Search permissions" });
    // The browser submits on Enter unless the keydown's default is prevented (jsdom doesn't submit by itself).
    expect(fireEvent.keyDown(search, { key: "Enter" })).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sends expectedUpdatedAt; on role.stale shows theirs, and Overwrite resends with their updatedAt", async () => {
    const theirs = role({ permissions: ["content.create", "tasks.read"], updatedAt: "2026-12-08T11:00:00.000Z" });
    const update = vi
      .spyOn(settingsApi, "updateRole")
      .mockRejectedValueOnce(new ApiError(409, "Someone changed this role while you were editing.", "role.stale", { role: theirs }))
      .mockResolvedValueOnce({ role: theirs });
    const { onSaved } = open(role());
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Someone changed this role while you were editing.");
    expect(update.mock.calls[0]![2]).toMatchObject({ expectedUpdatedAt: "2026-12-08T10:00:00.000Z" });
    fireEvent.click(screen.getByRole("button", { name: "Overwrite with mine" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(update.mock.calls[1]![2]).toMatchObject({ permissions: ["content.create", "content.approve"], expectedUpdatedAt: "2026-12-08T11:00:00.000Z" });
  });

  it("the stale notice lists name, description and permission differences", async () => {
    const theirs = role({ name: "Lead editor", description: "Runs content", updatedAt: "2026-12-08T11:00:00.000Z" });
    vi.spyOn(settingsApi, "updateRole").mockRejectedValueOnce(new ApiError(409, "x", "role.stale", { role: theirs }));
    open(role());
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Name: theirs “Lead editor”, yours “Lead”")).toBeTruthy();
    expect(screen.getByText("Description: theirs “Runs content”, yours none")).toBeTruthy();
    expect(screen.getByText(/you add approve/)).toBeTruthy();
  });

  it("only a name change still shows in the stale notice", async () => {
    const theirs = role({ name: "Renamed", updatedAt: "2026-12-08T11:00:00.000Z" });
    vi.spyOn(settingsApi, "updateRole").mockRejectedValueOnce(new ApiError(409, "x", "role.stale", { role: theirs }));
    open(role());
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Lead!" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Name: theirs “Renamed”, yours “Lead!”")).toBeTruthy();
    expect(screen.queryByText("Their version matches yours.")).toBeNull();
  });

  it("closing with unsaved changes asks first; Keep editing stays, Discard closes", async () => {
    const { onClose } = open(role());
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Discard your changes to this role?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByText("Discard your changes to this role?")).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("closing with nothing changed closes at once", async () => {
    const { onClose } = open(role());
    await screen.findByLabelText(/Approve content for publishing/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByText("Discard your changes to this role?")).toBeNull();
  });

  it("an emptied description is sent as \"\", so it clears", async () => {
    const update = vi.spyOn(settingsApi, "updateRole").mockResolvedValue({ role: role() });
    open(role({ description: "Old text" }));
    fireEvent.change(await screen.findByLabelText("Description (optional)"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0]![2]).toMatchObject({ description: "" });
  });

  it("spaces alone don't count as a change, so closing doesn't ask", async () => {
    const { onClose } = open(role());
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Lead " } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("ticking a key back keeps Who is affected mounted: one holders fetch", async () => {
    open(role());
    const approve = await screen.findByLabelText(/Approve content for publishing/);
    fireEvent.click(approve);
    await screen.findByText("Who is affected");
    fireEvent.click(approve);
    fireEvent.click(approve);
    await screen.findByText("Who is affected");
    expect(settingsApi.roleHolders).toHaveBeenCalledTimes(1);
  });

  it("Use their version loads theirs and keeps the drawer open", async () => {
    const theirs = role({ permissions: ["tasks.read"], updatedAt: "2026-12-08T11:00:00.000Z" });
    vi.spyOn(settingsApi, "updateRole").mockRejectedValueOnce(new ApiError(409, "x", "role.stale", { role: theirs }));
    const { onClose } = open(role());
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use their version" }));
    expect((screen.getByLabelText(/See tasks and projects/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Create and edit briefs/) as HTMLInputElement).checked).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("no updatedAt from the server: no expectedUpdatedAt sent", async () => {
    const update = vi.spyOn(settingsApi, "updateRole").mockResolvedValue({ role: role() });
    open(role({ updatedAt: undefined }));
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0]![2]).not.toHaveProperty("expectedUpdatedAt");
  });

  it("a deleted role (404) closes the drawer", async () => {
    vi.spyOn(settingsApi, "updateRole").mockRejectedValue(new ApiError(404, "This role was deleted"));
    const { onClose } = open(role());
    fireEvent.click(await screen.findByLabelText(/Approve content for publishing/));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

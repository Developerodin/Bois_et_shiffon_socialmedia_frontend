"use client";

import { useCallback, useRef, useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { settingsApi, type Role } from "@/components/settings/api";
import {
  ConfirmDialog,
  LoadedSection,
  useLoad,
  type Load,
} from "@/components/settings/shared";
import { SettingsTab } from "@/components/settings/settings-frame";
import { RoleDrawer } from "@/components/settings/role-drawer";
import { RoleCard } from "@/components/settings/role-card";

const holdersText = (n: number) => (n === 1 ? "1 person holds" : `${n} people hold`);
import { rememberFocus } from "@/components/settings/return-focus";

type Props = {
  workspaceId: string;
  can: Set<string>;
  roles: { state: Load<Role[]>; reload: () => void };
};

export function RolesTab({ workspaceId, can, roles }: Props) {
  const manage = can.has("roles.manage");
  // Owners can change a built-in role's permissions too; the Owner role itself always keeps everything.
  const owner = can.has("workspace.manage");
  const editBuiltIn = manage && owner;
  const catalogFetcher = useCallback(
    () => settingsApi.permissions().then((d) => d.permissions ?? []),
    [],
  );
  // The list is the board's roles load, which outlives tab switches; only the catalogue needs the tab cache.
  const catalog = useLoad(manage ? catalogFetcher : null, { cacheKey: `roles-catalog:${workspaceId}:-` });
  const [editing, setEditingState] = useState<Role | "new" | null>(null);
  const restoreFocus = useRef<(() => void) | null>(null);
  function setEditing(v: Role | "new" | null) {
    if (v) restoreFocus.current = rememberFocus("settings-panel-roles");
    setEditingState(v);
    if (!v) restoreFocus.current?.();
  }
  const [deleting, setDeleting] = useState<Role | null>(null);
  /** What just happened, for screen readers: the card itself shows it. */
  const [said, setSaid] = useState("");
  const { state, reload } = roles;

  const seeHolders = can.has("members.read") || manage;

  function group(title: string, rows: Role[]) {
    if (!rows.length) return null;
    return (
      <section aria-label={title} className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">{title}</h3>
        <ul className="grid gap-3 @3xl/settings:grid-cols-2">
          {rows.map((r) => {
            const fixed = r.isSystem && (r.slug === "owner" || r.slug === "admin");
            const mayEdit = !fixed && (r.isSystem ? editBuiltIn : manage);
            // Holding a role blocks editing it, except for owners (workspace.manage), as the server allows.
            const blockedByHolding = !!r.heldByMe && !owner;
            const editable = mayEdit && !blockedByHolding;
            return (
              <RoleCard
                key={r.id}
                workspaceId={workspaceId}
                role={r}
                canEdit={editable}
                canDelete={manage && !r.isSystem}
                heldNote={mayEdit && blockedByHolding}
                canSeeHolders={seeHolders}
                onEdit={() => setEditing(r)}
                onDelete={() => setDeleting(r)}
              />
            );
          })}
        </ul>
      </section>
    );
  }

  function list(data: Role[]) {
    const sorted = [...data].sort((a, b) => Number(b.isSystem) - Number(a.isSystem));
    return (
      <div className="flex flex-col gap-6">
        {group("Workspace roles", sorted.filter((r) => r.scope !== "PROJECT"))}
        {group("Project roles", sorted.filter((r) => r.scope === "PROJECT"))}
      </div>
    );
  }

  return (
    <SettingsTab>
      <span role="status" className="sr-only">{said}</span>
      <LoadedSection
        id="roles"
        title="Roles"
        description={
          manage
            ? "People who manage the workspace can change any built-in role except Owner and Admin. Custom roles let you build your own."
            : "Ask someone who manages roles to change these."
        }
        actions={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus /> New role
            </Button>
          ) : undefined
        }
        state={state}
        onRetry={reload}
        loadingLabel="Loading roles"
        // Role cards (Phase 3): an estimate until the Phase 3 browser check measures them.
        rowClass="h-40"
        empty={<EmptyState icon={ShieldCheck} title="No roles yet" description="Create a role to group permissions." />}
        forbidden={<EmptyState icon={ShieldCheck} title="You can't view roles" description="Ask someone who manages members to give you a role that can see roles." />}
      >
        {list}
      </LoadedSection>
      {editing !== null ? (
        <RoleDrawer
          workspaceId={workspaceId}
          role={editing === "new" ? null : editing}
          catalog={catalog.state}
          onRetryCatalog={catalog.reload}
          canSeeHolders={seeHolders}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setSaid(text);
            reload();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        returnFocus={{ fallbackId: "settings-panel-roles", removed: "roles-h" }}
        title={deleting ? `Delete the role ${deleting.name}?` : "Delete role?"}
        description={
          deleting
            ? (deleting.peopleCount ?? deleting.memberCount) > 0
              ? `${holdersText(deleting.peopleCount ?? deleting.memberCount)} this role. Move them to another role first, or the delete will be refused.`
              : "It is deleted for good, with its accepted, revoked and expired invitations. If an invitation using it is still pending, revoke that first."
            : ""
        }
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting) return;
          await settingsApi.deleteRole(workspaceId, deleting.id);
          setSaid(`The role ${deleting.name} was deleted.`);
          reload();
        }}
      />
    </SettingsTab>
  );
}

"use client";

import { useCallback, useId, useState } from "react";
import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { settingsApi, type Role, type RoleHolders } from "@/components/settings/api";
import { PermissionGroups, roleSummary } from "@/components/settings/permission-groups";
import { LoadError, useLoad } from "@/components/settings/shared";
import { cn } from "@/lib/utils";

/** Owner and Admin hold what the catalogue gives them (code-defined, refused by the server): no edit, a fixed summary. */
const FIXED_SUMMARY: Record<string, string> = { owner: "Everything, always", admin: "Everything except ownership" };

export const peopleLabel = (n: number | undefined) => (n === undefined ? null : n === 0 ? "No one yet" : n === 1 ? "1 person" : `${n} people`);

type Props = {
  workspaceId: string;
  role: Role;
  /** May edit this role (the tab decides from the matrix; held roles and Owner/Admin never). */
  canEdit: boolean;
  canDelete: boolean;
  /** Would be editable but the viewer holds it: say why there is no Edit. */
  heldNote: boolean;
  /** members.read or roles.manage: may ask who holds it (names only with members.read, the server decides). */
  canSeeHolders: boolean;
  onEdit: () => void;
  onDelete: () => void;
};

export function RoleCard({ workspaceId, role: r, canEdit, canDelete, heldNote, canSeeHolders, onEdit, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const bodyId = useId();
  const fixed = r.isSystem ? FIXED_SUMMARY[r.slug] : undefined;
  const summary = fixed ? null : roleSummary(r.permissions);
  const people = peopleLabel(r.peopleCount);

  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h4 className="font-display text-base font-medium leading-tight tracking-tight">{r.name}</h4>
            <span className="rounded-badge border border-border px-2 py-0.5 text-xs text-muted-foreground">
              {r.isSystem ? "Built-in" : "Custom"}
            </span>
          </div>
          {r.description ? <p className="mt-1 text-sm text-muted-foreground text-pretty">{r.description}</p> : null}
        </div>
        <div className="flex items-center gap-1">
          {people ? <span className="mr-2 text-xs text-muted-foreground">{people}</span> : null}
          {canEdit ? (
            <Button variant="ghost" size="icon" aria-label={`Edit ${r.name}`} onClick={onEdit}>
              <Pencil />
            </Button>
          ) : null}
          {canDelete ? (
            <Button variant="ghost" size="icon" aria-label={`Delete ${r.name}`} onClick={onDelete} className="text-muted-foreground hover:text-destructive">
              <Trash2 />
            </Button>
          ) : null}
        </div>
      </div>
      {fixed ? (
        <p className="text-sm">{fixed}</p>
      ) : summary!.length ? (
        <p className="text-sm text-pretty">
          {summary!.map((m, i) => (
            <span key={m.category}>
              {i ? " · " : ""}
              <span className="text-muted-foreground">{m.label}:</span> {m.text}
            </span>
          ))}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">No permissions</p>
      )}
      {heldNote ? (
        <p className="text-xs text-muted-foreground">
          You hold this role, so you can&apos;t edit it.
        </p>
      ) : null}
      <div>
        <Button variant="ghost" size="sm" className="-ml-3" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)}>
          <ChevronDown className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
          {open ? "Hide details" : "Show details"}
        </Button>
      </div>
      {open ? (
        <div id={bodyId} className="flex flex-col gap-4">
          {fixed ? null : (
            <>
              <PermissionGroups permissions={r.permissions} showKeys={showKeys} />
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={showKeys} onChange={(e) => setShowKeys(e.target.checked)} className="pointer-coarse:size-5" />
                Show permission keys
              </label>
            </>
          )}
          {canSeeHolders ? <Holders workspaceId={workspaceId} roleId={r.id} /> : null}
        </div>
      ) : null}
    </li>
  );
}

/** "Who has this role" (or `title`): fetched when shown, never per card in the list. */
export function Holders({ workspaceId, roleId, title = "Who has this role" }: { workspaceId: string; roleId: string; title?: string }) {
  const fetcher = useCallback(() => settingsApi.roleHolders(workspaceId, roleId), [workspaceId, roleId]);
  const { state, reload } = useLoad<RoleHolders>(fetcher);
  return (
    <div>
      <h5 className="text-xs font-medium text-muted-foreground">{title}</h5>
      {state.kind === "loading" ? (
        <p className="mt-1 text-sm text-muted-foreground" role="status">Loading…</p>
      ) : state.kind === "error" ? (
        <LoadError message={state.message} onRetry={reload} />
      ) : state.kind === "forbidden" ? (
        <p className="mt-1 text-sm text-muted-foreground">You can&apos;t see who holds roles.</p>
      ) : (
        <HolderList data={state.data} />
      )}
    </div>
  );
}

const who = (p: { name: string | null; email: string }) => p.name ?? p.email;

function HolderList({ data }: { data: RoleHolders }) {
  if (data.total === 0) return <p className="mt-1 text-sm text-muted-foreground">No one yet</p>;
  const shown = (data.people?.length ?? 0) + (data.projects ?? []).reduce((n, p) => n + (p.people?.length ?? 0), 0);
  // Workspace roles list people; project roles list grants (one person may be on two projects).
  const listable = data.projects ? data.projects.reduce((n, p) => n + p.count, 0) : data.total;
  const named = data.people !== undefined || data.projects?.some((p) => p.people !== undefined);
  return (
    <div className="mt-1 flex flex-col gap-2 text-sm">
      {data.people ? (
        <ul className="space-y-0.5">
          {data.people.map((p) => (
            <li key={p.memberId}>
              {who(p)}
              {p.name ? <span className="ml-2 text-xs text-muted-foreground">{p.email}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {data.projects?.map((proj) => (
        <div key={proj.brandId}>
          <p>
            {proj.brandName} <span className="text-xs text-muted-foreground">· {peopleLabel(proj.count)}</span>
          </p>
          {proj.people?.length ? (
            <ul className="ml-3 space-y-0.5">
              {proj.people.map((p) => (
                <li key={p.grantId}>
                  {who(p)}
                  {p.name ? <span className="ml-2 text-xs text-muted-foreground">{p.email}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ))}
      {!named && !data.projects ? <p>{peopleLabel(data.total)}</p> : null}
      {data.otherPeople ? (
        <p className="text-muted-foreground">
          {data.projects?.length ? "and " : ""}
          {peopleLabel(data.otherPeople)} on other projects
        </p>
      ) : null}
      {named && shown < listable ? (
        <p className="text-xs text-muted-foreground">Showing the first {shown}.</p>
      ) : null}
    </div>
  );
}

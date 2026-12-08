"use client";

import { useCallback, useRef, useState } from "react";
import { FolderLock, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LiveNotice } from "@/components/ui/notice";
import { errorMessage, settingsApi, type ProjectPeople } from "@/components/settings/api";
import { rememberFocus } from "@/components/settings/return-focus";
import {
  ConfirmDialog,
  LoadedSection,
  formatDate,
  selectClass,
  useLoad,
} from "@/components/settings/shared";
import { SettingsTab } from "@/components/settings/settings-frame";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { brandBase } from "@/lib/tasks-api";

type Props = { workspaceId: string; brandId: string; canManage: boolean };

/** Who works on the open project: people from the workspace role, project members, pending invites. */
export function ProjectAccessTab({ workspaceId, brandId, canManage }: Props) {
  const fetcher = useCallback(() => settingsApi.projectPeople(workspaceId, brandId), [workspaceId, brandId]);
  const { zones } = useBrandTimes(brandBase(workspaceId, brandId));
  const { state, reload } = useLoad(fetcher, { cacheKey: `project:${workspaceId}:${brandId}` });
  const [status, setStatus] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: string; label: string; invite: boolean } | null>(null);
  // The confirm dialogs open from code (no trigger), so Radix can't put focus back on close: remember the opener.
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  const askRemove = (next: { id: string; label: string; invite: boolean }) => {
    restoreFocus.current = rememberFocus("settings-panel-project");
    setRemoving(next);
  };

  const roles = state.kind === "ready" ? state.data.roles : [];
  const pickedRole = roleId || roles.find((r) => r.name === "Creator")?.id || roles[0]?.id || "";

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    // The last line stays until this one's result replaces it (no jump while the request runs).
    try {
      await fn();
      reload();
    } catch (err) {
      setStatus({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    void run("add", async () => {
      const res = await settingsApi.addToProject(workspaceId, brandId, { email: email.trim(), roleId: pickedRole });
      setEmail("");
      setStatus(
        !res.invited
          ? { ok: true, text: `${email.trim()} now has access to this project.` }
          : res.emailDelivery === "not_configured"
            ? { ok: true, text: "Invitation created. Email isn't set up, so share this link:", link: res.inviteUrl }
            : { ok: true, text: `Invitation sent to ${email.trim()}.` },
      );
    });
  }

  const list = ({ viaWorkspace, people, invitations }: ProjectPeople) => {
    const row = "flex flex-col gap-3 px-5 py-4 @2xl/settings:flex-row @2xl/settings:items-center @2xl/settings:justify-between";
    return (
      <ul className="-mx-5 divide-y divide-border">
        {people.map((p) => (
          <li key={p.id} className={row}>
            <Person name={p.name} email={p.email} />
            <div className="flex items-center gap-2">
              {canManage ? (
                <select
                  aria-label={`Project role for ${p.name ?? p.email}`}
                  value={p.role.id}
                  disabled={busy === p.id}
                  onChange={(e) => {
                    const next = e.target.value;
                    void run(p.id, async () => {
                      await settingsApi.changeProjectRole(workspaceId, brandId, p.id, next);
                      setStatus({ ok: true, text: `${p.name ?? p.email} is now ${roles.find((r) => r.id === next)?.name ?? "updated"}.` });
                    });
                  }}
                  className={selectClass}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              ) : (
                <span className="text-sm">{p.role.name}</span>
              )}
              {canManage ? (
                <Button variant="ghost" size="icon" aria-label={`Remove ${p.name ?? p.email} from this project`} onClick={() => askRemove({ id: p.id, label: p.name ?? p.email ?? "this person", invite: false })} className="text-muted-foreground hover:text-destructive">
                  <Trash2 />
                </Button>
              ) : null}
            </div>
          </li>
        ))}
        {invitations.map((i) => (
          <li key={i.id} className={row}>
            <Person name={null} email={i.email} note={`Invited as ${i.role.name} · expires ${formatDate(i.expiresAt, zones)}`} />
            {canManage ? (
              <Button variant="outline" size="sm" onClick={() => askRemove({ id: i.id, label: i.email, invite: true })}>Revoke</Button>
            ) : null}
          </li>
        ))}
        {viaWorkspace.map((m) => (
          <li key={m.userId} className={row}>
            <Person name={m.name} email={m.email} />
            <span className="text-sm text-muted-foreground">{m.role} · every project</span>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <SettingsTab>
      <LoadedSection
        id="project"
        title="Project access"
        description="People working on this project. Someone invited here sees only this project, with the role you pick. Workspace owners and admins reach every project."
        className="pb-0"
        state={state}
        onRetry={reload}
        loadingLabel="Loading project access"
        // The real rows (measured 2026-12-08): 73 px side by side, 105–121 px stacked.
        rowClass="h-28 @2xl/settings:h-[73px]"
        inset
        forbidden={<EmptyState icon={FolderLock} title="You can't see this project's people" description="Ask a project admin for access." />}
      >
        {(data) => (
          <>
            {canManage ? (
              <form onSubmit={add} className="flex max-w-3xl flex-col gap-2 pb-4 @2xl/settings:flex-row @2xl/settings:items-end">
                <label className="flex flex-1 flex-col gap-1.5 text-sm">
                  <span className="text-muted-foreground">Colleague&apos;s email</span>
                  <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="text-muted-foreground">Project role</span>
                  <select value={pickedRole} onChange={(e) => setRoleId(e.target.value)} className={selectClass}>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id} title={r.description ?? undefined}>{r.name}</option>
                    ))}
                  </select>
                </label>
                <Button type="submit" disabled={busy === "add" || !pickedRole}>
                  <UserPlus /> {busy === "add" ? "Adding…" : "Add to project"}
                </Button>
              </form>
            ) : null}
            {/* The line stays until the next result replaces it or the reader dismisses it. Only the text is read out:
                the share link shows under it, never spoken. */}
            <LiveNotice note={status} onDismiss={() => setStatus(null)} className="pb-4">
              {status?.link ? (
                <Input readOnly aria-label="Invitation link" value={status.link} onFocus={(e) => e.currentTarget.select()} className="mt-2 font-mono text-xs" />
              ) : null}
            </LiveNotice>
            {list(data)}
          </>
        )}
      </LoadedSection>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          restoreFocus.current?.();
        }}
        title={removing?.invite ? "Revoke invitation?" : "Remove from project?"}
        description={removing ? (removing.invite ? `The link sent to ${removing.label} will stop working.` : `${removing.label} will lose access to this project immediately.`) : ""}
        confirmLabel={removing?.invite ? "Revoke" : "Remove"}
        onConfirm={async () => {
          if (!removing) return;
          if (removing.invite) await settingsApi.revokeProjectInvitation(workspaceId, brandId, removing.id);
          else await settingsApi.removeFromProject(workspaceId, brandId, removing.id);
          // The row goes away: focus its neighbour (or the heading) now, not the opener; nothing more on close.
          restoreFocus.current?.({ removed: "project-h" });
          restoreFocus.current = null;
          reload();
        }}
      />
    </SettingsTab>
  );
}

/** `email`: absent for people who don't manage the project. */
function Person({ name, email, note }: { name: string | null; email?: string; note?: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-medium text-foreground">{name ?? email ?? "Unnamed member"}</p>
      <p className="truncate text-xs text-muted-foreground">{note ?? (name ? (email ?? "") : "")}</p>
    </div>
  );
}

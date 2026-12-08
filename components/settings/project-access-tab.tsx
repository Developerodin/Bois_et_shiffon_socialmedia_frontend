"use client";

import { useCallback, useDeferredValue, useRef, useState } from "react";
import { FolderLock, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LiveNotice } from "@/components/ui/notice";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilterSelect } from "@/components/ui/filter-select";
import { SearchField } from "@/components/ui/search-field";
import { errorMessage, settingsApi, type EmailDelivery, type ProjectPeople } from "@/components/settings/api";
import { InviteLink } from "@/components/settings/invite-link";
import { projectRoleRefusal, SELF_PROJECT_ROLE } from "@/components/settings/people";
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

type Props = {
  workspaceId: string;
  brandId: string;
  canManage: boolean;
  /** The caller's permissions on this project (workspace role ∪ project grant). */
  can: ReadonlySet<string>;
};
type Removing = { id: string; label: string; invite: boolean };
const DELIVERY: Record<EmailDelivery, string> = {
  sent: "Invitation email sent.",
  queued: "Invitation email queued — it should arrive shortly.",
  not_configured: "Email not configured — share this link.",
};

/** Who works on the open project: project members, pending invites, and people from the workspace role. */
export function ProjectAccessTab({ workspaceId, brandId, canManage, can }: Props) {
  const fetcher = useCallback(() => settingsApi.projectPeople(workspaceId, brandId), [workspaceId, brandId]);
  const { zones } = useBrandTimes(brandBase(workspaceId, brandId));
  const { state, reload } = useLoad(fetcher, { cacheKey: `project:${workspaceId}:${brandId}` });
  // What the peer rule needs beyond this project's permissions: the workspace ones and which keys are project keys.
  const ruleFetcher = useCallback(
    () =>
      Promise.all([settingsApi.myPermissions(workspaceId), settingsApi.permissions()]).then(([ws, catalog]) => ({
        wsPerms: new Set(ws.permissions ?? []),
        projectKeys: new Set((catalog.permissions ?? []).filter((p) => p.scope === "PROJECT").map((p) => p.key)),
      })),
    [workspaceId],
  );
  const rule = useLoad(canManage ? ruleFetcher : null, { cacheKey: `project-rule:${workspaceId}:-` });
  const [status, setStatus] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [resending, setResending] = useState<{ id: string; email: string } | null>(null);
  const [sent, setSent] = useState<{ email: string; url: string; delivery: EmailDelivery } | null>(null);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const query = useDeferredValue(q.toLowerCase());
  // The confirm dialogs open from code (no trigger), so Radix can't put focus back on close: remember the opener.
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  const remember = () => {
    restoreFocus.current = rememberFocus("settings-panel-project");
  };
  const askRemove = (next: Removing) => {
    remember();
    setRemoving(next);
  };

  const roles = state.kind === "ready" ? state.data.roles : [];
  const pickedRole = roleId || roles.find((r) => r.name === "Creator")?.id || roles[0]?.id || "";
  const me = state.kind === "ready" ? state.data.me : undefined;

  /** Why the caller can't act on this grant (the server's rule, mirrored), or null. Unknown yet: null (the server decides). */
  function refusal(p: ProjectPeople["people"][number]) {
    if (rule.state.kind !== "ready") return p.userId === me ? SELF_PROJECT_ROLE : null;
    return projectRoleRefusal({ self: p.userId === me, wsPerms: rule.state.data.wsPerms, projectPerms: can, projectKeys: rule.state.data.projectKeys, target: p.role.permissions ?? [] });
  }

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    // The last line stays until this one's result replaces it (no jump while the request runs).
    try {
      await fn();
      reload();
    } catch (err) {
      // A refusal (project.peerRole, project.selfRole) shows the server's reason.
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
    const hit = (...texts: (string | null | undefined)[]) => !query || texts.some((t) => t?.toLowerCase().includes(query));
    const shownPeople = people.filter((p) => hit(p.name, p.email) && (!roleFilter || p.role.id === roleFilter));
    const shownInvites = invitations.filter((i) => hit(i.email) && (!roleFilter || i.role.id === roleFilter));
    // Workspace roles aren't project roles: a role filter leaves them out.
    const shownWorkspace = roleFilter ? [] : viaWorkspace.filter((m) => hit(m.name, m.email));
    const filtered = !!(q || roleFilter);
    const total = people.length + invitations.length + viaWorkspace.length;
    const shown = shownPeople.length + shownInvites.length + shownWorkspace.length;
    const row = "flex flex-col gap-3 px-5 py-4 @2xl/settings:flex-row @2xl/settings:items-center @2xl/settings:justify-between";
    const heading = "px-5 pb-2 pt-5 text-xs font-medium uppercase tracking-wide text-muted-foreground";
    return (
      <div className="flex flex-col gap-4">
        <ul className="max-w-prose list-disc pl-5 text-sm text-muted-foreground">
          <li>Project access: someone added here sees only this project, with the project role you pick.</li>
          <li>Workspace membership alone shows no project: a Member sees only the projects they are added to.</li>
          <li>Workspace owners and admins reach every project through their workspace role.</li>
        </ul>
        {!canManage ? <p className="text-sm text-muted-foreground">Ask a project admin to change who has access.</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={q} onChange={setQ} debounceMs={0} label="Search people by name or email" placeholder="Search people" className="flex-1 basis-56" />
          <FilterSelect label="Project role" value={roleFilter} onChange={setRoleFilter} options={[{ value: "", label: "Any role" }, ...roles.map((r) => ({ value: r.id, label: r.name }))]} />
        </div>
        {filtered ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span role="status" className="tabular-nums">{shown === 0 ? "No matches" : `${shown} of ${total}`}</span>
            <button type="button" className="underline underline-offset-2 hover:text-foreground pointer-coarse:min-h-11" onClick={() => { setQ(""); setRoleFilter(""); }}>
              Clear filters
            </button>
          </div>
        ) : null}
        <div className="-mx-5">
          {shownPeople.length ? (
            <section aria-labelledby="project-on-h">
              <h3 id="project-on-h" className={heading}>On this project</h3>
              <ul className="divide-y divide-border">
                {shownPeople.map((p) => {
                  const why = canManage ? refusal(p) : null;
                  const self = p.userId === me;
                  const who = p.name ?? p.email ?? "this person";
                  return (
                    <li key={p.id} className={row}>
                      <Person name={p.name} email={p.email} note={p.grantedAt ? `${p.name && p.email ? `${p.email} · ` : ""}Added ${formatDate(p.grantedAt, zones)}` : undefined} />
                      <div className="flex flex-col gap-1 @2xl/settings:items-end">
                        <div className="flex items-center gap-2">
                          {canManage ? (
                            <select
                              aria-label={why ? `Project role for ${who}: ${p.role.name}. ${why}` : `Project role for ${who}`}
                              value={p.role.id}
                              disabled={!!why || busy === p.id}
                              onChange={(e) => {
                                const next = e.target.value;
                                void run(p.id, async () => {
                                  await settingsApi.changeProjectRole(workspaceId, brandId, p.id, next);
                                  setStatus({ ok: true, text: `${who} is now ${roles.find((r) => r.id === next)?.name ?? "updated"}.` });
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
                            <Button
                              variant="ghost"
                              size="icon"
                              // Leaving the project yourself stays possible; someone at your level or above can't be removed.
                              disabled={!!why && !self}
                              aria-label={self ? "Leave this project" : `Remove ${who} from this project`}
                              onClick={() => askRemove({ id: p.id, label: self ? "yourself" : who, invite: false })}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 />
                            </Button>
                          ) : null}
                        </div>
                        {why ? <p aria-hidden className="text-xs text-muted-foreground">{why}</p> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {shownInvites.length ? (
            <section aria-labelledby="project-pending-h">
              <h3 id="project-pending-h" className={heading}>Pending invitations</h3>
              <ul className="divide-y divide-border">
                {shownInvites.map((i) => (
                  <li key={i.id} className={row}>
                    <Person name={null} email={i.email} note={`Invited as ${i.role.name} · expires ${formatDate(i.expiresAt, zones)}`} />
                    {canManage ? (
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" aria-label={`Resend the invitation to ${i.email}`} onClick={() => { remember(); setResending({ id: i.id, email: i.email }); }}>Resend</Button>
                        <Button variant="outline" size="sm" aria-label={`Revoke the invitation to ${i.email}`} onClick={() => askRemove({ id: i.id, label: i.email, invite: true })}>Revoke</Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {shownWorkspace.length ? (
            <section aria-labelledby="project-ws-h">
              <h3 id="project-ws-h" className={heading}>Through the workspace</h3>
              <ul className="divide-y divide-border">
                {shownWorkspace.map((m) => (
                  <li key={m.userId} className={row}>
                    <Person name={m.name} email={m.email} />
                    <span className="text-sm text-muted-foreground">{m.role} · Every project</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <SettingsTab>
      <LoadedSection
        id="project"
        title="Project access"
        description="People working on this project, the invitations waiting, and who reaches it through the workspace."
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
      {sent ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (open) return;
            setSent(null);
            restoreFocus.current?.();
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Invitation resent</DialogTitle>
              <DialogDescription>
                {DELIVERY[sent.delivery]} The earlier link to {sent.email} no longer works.
              </DialogDescription>
            </DialogHeader>
            <InviteLink url={sent.url} />
            <DialogFooter>
              <Button onClick={() => { setSent(null); restoreFocus.current?.(); }}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      <ConfirmDialog
        open={resending !== null}
        onOpenChange={(open) => {
          if (!open) setResending(null);
        }}
        // The result dialog takes over from here; focus goes back to the row when that closes.
        onCloseAutoFocus={(e) => e.preventDefault()}
        title={resending ? `Resend the invitation to ${resending.email}?` : ""}
        description="A new link is emailed and the old one stops working."
        confirmLabel="Resend"
        confirmVariant="default"
        onConfirm={async () => {
          if (!resending) return;
          const res = await settingsApi.resendProjectInvitation(workspaceId, brandId, resending.id);
          setSent({ email: resending.email, url: res.inviteUrl, delivery: res.emailDelivery });
          reload();
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          restoreFocus.current?.();
        }}
        title={removing ? (removing.invite ? `Revoke the invitation to ${removing.label}?` : removing.label === "yourself" ? "Leave this project?" : `Remove ${removing.label} from this project?`) : ""}
        description={removing ? (removing.invite ? `The link sent to ${removing.label} will stop working.` : removing.label === "yourself" ? "You'll lose access to this project immediately." : `${removing.label} will lose access to this project immediately.`) : ""}
        confirmLabel={removing?.invite ? "Revoke" : removing?.label === "yourself" ? "Leave" : "Remove"}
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

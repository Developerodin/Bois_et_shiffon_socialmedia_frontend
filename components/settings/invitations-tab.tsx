"use client";

import { useCallback, useId, useRef, useState } from "react";
import { InviteLink } from "@/components/settings/invite-link";
import { givableRoles, invitationEnds } from "@/components/settings/people";
import { rememberFocus } from "@/components/settings/return-focus";
import { Mail, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  errorMessage,
  settingsApi,
  INVITATION_STATUSES,
  type EmailDelivery,
  type Invitation,
  type InvitationPage,
  type InvitationStatus,
  type Role,
} from "@/components/settings/api";
import { Pagination } from "@/components/ui/pagination";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  ConfirmDialog,
  LoadedSection,
  formatDate,
  selectClass,
  useLoad,
} from "@/components/settings/shared";
import { BARS, SECTIONS } from "@/components/settings/settings-skeletons";
import { SettingsTab } from "@/components/settings/settings-frame";
import { useBrandTimes } from "@/components/shell/brand-zone";

const STATUS: Record<InvitationStatus, { label: string; none: string }> = {
  PENDING: { label: "Pending", none: "No pending invitations" },
  ACCEPTED: { label: "Accepted", none: "No accepted invitations" },
  EXPIRED: { label: "Expired", none: "No expired invitations" },
  REVOKED: { label: "Revoked", none: "No revoked invitations" },
  REPLACED: { label: "Replaced", none: "No replaced invitations" },
};

const DELIVERY: Record<EmailDelivery, string> = {
  sent: "Invitation email sent.",
  queued: "Invitation email queued — it should arrive shortly.",
  not_configured: "Email not configured — share this link.",
};

type Props = { workspaceId: string; can: ReadonlySet<string>; roles: Role[] };
type StatusChoice = "" | InvitationStatus;

export function InvitationsTab({ workspaceId, can, roles }: Props) {
  // Workspace invitations, not a brand's: the viewer's days.
  const { zones } = useBrandTimes(null);
  const [page, setPage] = useState(1);
  const [pill, setPill] = useState<StatusChoice>("");
  const [q, setQ] = useState("");
  const fetcher = useCallback(
    () => settingsApi.invitations(workspaceId, { page, status: pill || undefined, q: q || undefined }),
    [workspaceId, page, pill, q],
  );
  // One key for every page, pill and search: a change refetches with the last rows still up, so the toolbar (in the
  // loaded body) stays mounted and keeps focus while typing or arrowing through the pills.
  const { state, reload } = useLoad(fetcher, { cacheKey: `invitations:${workspaceId}:-` });
  const [inviting, setInviting] = useState(false);
  const restoreFocus = useRef<(() => void) | null>(null);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const [resending, setResending] = useState<Invitation | null>(null);
  // The new link lives only here, for the dialog that shows it.
  const [sent, setSent] = useState<{ email: string; url: string; delivery: EmailDelivery } | null>(null);
  /** What just happened, for screen readers: the row itself shows it. */
  const [said, setSaid] = useState("");
  const date = (iso: string) => formatDate(iso, zones);

  // A page past the end (rows went away meanwhile): back to the last page.
  const last = state.kind === "ready" ? Math.max(1, Math.ceil(state.data.total / state.data.pageSize)) : 1;
  if (state.kind === "ready" && page > last && state.data.invitations.length === 0) setPage(last);

  const openDialog = (open: () => void) => {
    restoreFocus.current = rememberFocus("settings-panel-invitations");
    open();
  };

  const body = (data: InvitationPage) => {
    const rows = data.invitations;
    const pills = (["", ...INVITATION_STATUSES] as StatusChoice[]).map((value) => ({
      value,
      label: value ? STATUS[value].label : "All",
      count: data.counts[value || "ALL"],
    }));
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedRadios
            label="Show invitations"
            name="invitation-status"
            size="sm"
            scrollable
            value={pill}
            onChange={(v) => {
              setPill(v);
              setPage(1);
            }}
            options={pills}
          />
          <SearchField
            value={q}
            onChange={(next) => {
              setQ(next);
              setPage(1);
            }}
            label="Search invitations by email"
            placeholder="Search by email"
            className="flex-1 basis-56"
          />
        </div>
        {rows.length === 0 ? (
          <p className="flex flex-wrap items-center gap-2 pb-5 text-sm text-muted-foreground">
            {q ? "No invitations match" : pill ? STATUS[pill].none : "No invitations yet. Invite a teammate by email."}
            {q ? (
              <button type="button" className="underline underline-offset-2 hover:text-foreground pointer-coarse:min-h-11" onClick={() => setQ("")}>
                Clear
              </button>
            ) : null}
          </p>
        ) : (
          <ResponsiveTable
            bare
            container="settings"
            at="@3xl"
            head={["Invitation", "Status", "Sent", "Ends", { label: "Actions", srOnly: true }]}
            columnClass={["", "", "", "", "w-48"]}
            rowKey={(i) => rows[i]!.id}
            rowLabel={(i) => rows[i]!.email}
            rows={rows.map((inv) => [
              <div key="who" className="min-w-0">
                <p className="truncate font-medium text-foreground">{inv.email}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {inv.role.name} · {inv.project ?? "Workspace"}
                </p>
              </div>,
              <StatusBadge key="status" status={inv.status}>{STATUS[inv.status].label}</StatusBadge>,
              <div key="sent">
                <p className="text-foreground">{date(inv.createdAt)}</p>
                {inv.invitedBy ? <p className="text-xs text-muted-foreground">by {inv.invitedBy}</p> : null}
              </div>,
              <span key="ends" className="text-foreground">{invitationEnds(inv, date)}</span>,
              <div key="actions" className="flex flex-wrap justify-end gap-2">
                {inv.status === "PENDING" || inv.status === "EXPIRED" ? (
                  <Button variant="outline" size="sm" aria-label={`Resend the invitation to ${inv.email}`} onClick={() => openDialog(() => setResending(inv))}>
                    Resend
                  </Button>
                ) : null}
                {inv.status === "PENDING" ? (
                  <Button variant="outline" size="sm" aria-label={`Revoke the invitation to ${inv.email}`} onClick={() => setRevoking(inv)}>
                    Revoke
                  </Button>
                ) : null}
              </div>,
            ])}
          />
        )}
        <Pagination
          label="Invitation pages"
          page={data.page}
          totalPages={last}
          total={data.total}
          pageSize={data.pageSize}
          shown={rows.length}
          onPage={setPage}
        />
      </div>
    );
  };

  return (
    <SettingsTab>
      <span role="status" className="sr-only">{said}</span>
      <LoadedSection
        {...SECTIONS.invitations}
        actions={
          <Button onClick={() => openDialog(() => setInviting(true))}>
            <UserPlus /> Invite
          </Button>
        }
        state={state}
        onRetry={reload}
        skeleton={<BARS.invitations />}
        forbidden={
          <EmptyState
            icon={Mail}
            title="You can't manage invitations"
            description="Ask someone who manages members to give you a role that can invite people."
          />
        }
      >
        {body}
      </LoadedSection>
      {inviting ? (
        <InviteDialog
          addsToProjects={can.has("project.members.manage")}
          workspaceId={workspaceId}
          roles={givableRoles(roles, can)}
          onClose={() => {
            setInviting(false);
            restoreFocus.current?.();
          }}
          onInvited={reload}
        />
      ) : null}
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
              <Button
                onClick={() => {
                  setSent(null);
                  restoreFocus.current?.();
                }}
              >
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      <ConfirmDialog
        open={resending !== null}
        onOpenChange={(open) => {
          if (open) return;
          setResending(null);
        }}
        // The result dialog takes over from here; focus goes back to the row when that closes.
        onCloseAutoFocus={(e) => e.preventDefault()}
        title={resending ? `Resend the invitation to ${resending.email}?` : ""}
        description="A new link is emailed and the old one stops working."
        confirmLabel="Resend"
        confirmVariant="default"
        onConfirm={async () => {
          if (!resending) return;
          const res = await settingsApi.resendInvitation(workspaceId, resending.id);
          setSent({ email: resending.email, url: res.inviteUrl, delivery: res.emailDelivery });
          reload();
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        // The row stays, or leaves a filtered list, but its Revoke button goes either way.
        returnFocus={{ fallbackId: "settings-panel-invitations", removed: "invitations-h" }}
        title={revoking ? `Revoke the invitation to ${revoking.email}?` : ""}
        description={revoking ? `The link sent to ${revoking.email} will stop working.` : ""}
        confirmLabel="Revoke"
        onConfirm={async () => {
          if (!revoking) return;
          await settingsApi.revokeInvitation(workspaceId, revoking.id);
          setSaid(`The invitation to ${revoking.email} was revoked.`);
          reload();
        }}
      />
    </SettingsTab>
  );
}

function InviteDialog({
  addsToProjects,
  workspaceId,
  roles,
  onClose,
  onInvited,
}: {
  /** They can add people to projects themselves. */
  addsToProjects: boolean;
  workspaceId: string;
  roles: Role[];
  onClose: () => void;
  onInvited: () => void;
}) {
  const noRoleId = useId();
  const hintId = useId();
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState(
    () => (roles.find((r) => r.slug === "member") ?? roles[0])?.id ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; delivery: EmailDelivery } | null>(null);
  // Going by the permission, not the role's name: own roles can leave it out too.
  const seesNoProject = roles.some((r) => r.id === roleId && !r.permissions.includes("brand.read"));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await settingsApi.invite(workspaceId, { email: email.trim(), roleId });
      setResult({ url: res.inviteUrl, delivery: res.emailDelivery });
      onInvited();
    } catch (err) {
      setError(errorMessage(err, "Couldn't send the invitation."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{result ? "Invitation created" : "Invite a teammate"}</DialogTitle>
          <DialogDescription>
            {result
              ? DELIVERY[result.delivery]
              : "They'll get a link to join this workspace with the role you choose."}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="flex flex-col gap-4">
            <InviteLink url={result.url} />
            {seesNoProject && <p className="text-sm">Next step: once they’ve joined, {addsToProjects ? "add them to a project under Project access." : "someone who manages Project access adds them to a project."}</p>}
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-5">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Email</span>
              <Input
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@example.com"
              />
            </label>
            {roles.length === 0 ? (
              <p id={noRoleId} className="text-sm text-muted-foreground">
                There&apos;s no role you can give. Ask someone who manages members to invite them.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="text-muted-foreground">Role</span>
                  <select required value={roleId} onChange={(e) => setRoleId(e.target.value)} aria-describedby={seesNoProject ? hintId : undefined} className={selectClass}>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                {seesNoProject && (
                  <p id={hintId} className="text-xs text-muted-foreground">People with this role don’t see any project until {addsToProjects ? "you add them to one. After they join, do that under Project access." : "someone adds them to one."}</p>
                )}
              </div>
            )}
            <p aria-live="polite" className="text-sm text-destructive empty:hidden">
              {error}
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !roleId} aria-describedby={roles.length === 0 ? noRoleId : undefined}>
                {busy ? "Sending…" : "Send invitation"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

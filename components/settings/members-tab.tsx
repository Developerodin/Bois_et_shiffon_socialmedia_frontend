"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LiveNotice } from "@/components/ui/notice";
import {
  errorMessage,
  settingsApi,
  type Member,
  type MemberStatus,
  type Role,
} from "@/components/settings/api";
import { undoRoleChange } from "@/components/settings/role-undo";
import { rememberFocus } from "@/components/settings/return-focus";
import { toast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  ConfirmDialog,
  LoadedSection,
  formatDate,
  selectClass,
  useLoad,
  type Load,
} from "@/components/settings/shared";
import { SettingsTab } from "@/components/settings/settings-frame";
import { useBrandTimes } from "@/components/shell/brand-zone";

const STATUS: Record<MemberStatus, { label: string }> = {
  ACTIVE: { label: "Active" },
  INVITED: { label: "Invited" },
  DISABLED: { label: "Disabled" },
};

type Props = {
  workspaceId: string;
  can: Set<string>;
  roles: Role[];
  onRolesChanged: () => void;
};

export function MembersTab({ workspaceId, can, roles, onRolesChanged }: Props) {
  // Members belong to the workspace, not a brand: their dates are the viewer's days.
  const { zones } = useBrandTimes(null);
  const fetcher = useCallback(
    () => settingsApi.members(workspaceId).then((d) => ({ members: d.members ?? [], me: d.me })),
    [workspaceId],
  );
  const { state, reload } = useLoad(fetcher, { cacheKey: `members:${workspaceId}:-` });
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [handingOver, setHandingOver] = useState<Member | null>(null);
  // The confirm dialogs open from code (no trigger), so Radix can't put focus back on close: remember the opener.
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  const openDialog = (open: () => void) => {
    restoreFocus.current = rememberFocus("settings-panel-members");
    open();
  };
  const router = useRouter();
  const me = state.kind === "ready" ? state.data.me : null;
  const iAmPrimary = state.kind === "ready" && state.data.members.some((m) => m.isPrimaryOwner && m.userId === me);
  const manage = can.has("members.manage") && roles.length > 0;

  // Undo re-sends the old role (last write wins): if someone else changed it meanwhile, Undo overwrites that too.
  // The toast outlives this tab for up to 10 s; the call is then harmless (it only writes that role again).
  async function changeRole(member: Member, roleId: string, offerUndo = true) {
    if (roleId === member.role.id) return;
    setPending(member.id);
    // The last line stays until this one's result replaces it (no jump while the request runs).
    try {
      await settingsApi.updateMember(workspaceId, member.id, roleId);
      const role = roles.find((r) => r.id === roleId);
      const who = member.name ?? member.email;
      // Leaving Owner yourself can't be undone by you: only an owner can give ownership back (the server says 409).
      const leftOwnSeat = member.userId === me && member.role.slug === "owner" && role?.slug !== "owner";
      setStatus({ ok: true, text: leftOwnSeat ? `You're now ${role?.name ?? "updated"}. Only an owner can make you Owner again.` : `${who} is now ${role?.name ?? "updated"}.` });
      if (offerUndo && !leftOwnSeat)
        toast({
          title: "Role changed",
          detail: `${who} is now ${role?.name ?? "updated"}`,
          tone: "success",
          action: {
            label: "Undo",
            onAction: () => {
              const undo = undoRoleChange(member, roleId);
              void changeRole(undo.member, undo.roleId, false);
            },
          },
        });
      reload();
      onRolesChanged();
      // Your own role is also in the shell (sidebar, permissions), which the server renders: refresh it.
      if (member.userId === me) router.refresh();
    } catch (err) {
      setStatus({ ok: false, text: errorMessage(err, "Couldn't change the role.") });
    } finally {
      setPending(null);
    }
  }

  function roleControl(m: Member) {
    if (m.isPrimaryOwner)
      return (
        <span className="inline-flex items-center gap-1.5 text-sm text-foreground">
          <Crown aria-hidden className="size-3.5 text-primary" /> Owner · primary
        </span>
      );
    if (!manage) return <span className="text-sm text-foreground">{m.role.name}</span>;
    return (
      <select
        aria-label={`Role for ${m.name ?? m.email}`}
        value={m.role.id}
        disabled={pending === m.id}
        onChange={(e) => void changeRole(m, e.target.value)}
        className={selectClass}
      >
        {roles.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    );
  }

  function removeControl(m: Member) {
    const handOver = iAmPrimary && !m.isPrimaryOwner && m.status === "ACTIVE" ? (
      <Button variant="ghost" size="icon" aria-label={`Make ${m.name ?? m.email} the primary owner`} title="Make primary owner" onClick={() => openDialog(() => setHandingOver(m))} className="text-muted-foreground hover:text-foreground">
        <Crown />
      </Button>
    ) : null;
    if (!can.has("members.manage") || m.isPrimaryOwner) return handOver;
    return (
      <>
      {handOver}
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${m.name ?? m.email}`}
        onClick={() => openDialog(() => setRemoving(m))}
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2 />
      </Button>
      </>
    );
  }

  // The list is the card's body; `me` rides along for the primary-owner check above.
  const list: Load<Member[]> = state.kind === "ready" ? { kind: "ready", data: state.data.members } : state;
  const body = (members: Member[]) => (
    <>
      {/* Table where the tab is 768 px or wider (1722, 1440, 1024), cards below (1280 with the assistant docked, 768, phones). */}
      <div className="-mx-5 hidden overflow-x-auto @3xl/settings:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">Member</th>
              <th scope="col" className="px-5 py-3 font-medium">Status</th>
              <th scope="col" className="w-44 px-5 py-3 font-medium">Role</th>
              <th scope="col" className="px-5 py-3 font-medium">Joined</th>
              <th scope="col" className="w-24 px-5 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-5 py-4">
                  <p className="font-medium text-foreground">{m.name ?? "—"}</p>
                  <p className="text-xs text-muted-foreground">{m.email}</p>
                </td>
                <td className="px-5 py-4">
                  <StatusBadge status={m.status}>{STATUS[m.status].label}</StatusBadge>
                </td>
                <td className="px-5 py-4">{roleControl(m)}</td>
                <td className="px-5 py-4 text-muted-foreground">{formatDate(m.joinedAt, zones)}</td>
                <td className="px-5 py-4">
                  {/* Crown and bin side by side: a row stays one control tall. */}
                  <div className="flex justify-end gap-1">{removeControl(m)}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="-mx-5 divide-y divide-border @3xl/settings:hidden">
        {members.map((m) => (
          <li key={m.id} className="flex flex-col gap-4 px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{m.name ?? m.email}</p>
                {m.name ? <p className="truncate text-xs text-muted-foreground">{m.email}</p> : null}
              </div>
              <StatusBadge status={m.status}>{STATUS[m.status].label}</StatusBadge>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1">{roleControl(m)}</div>
              {removeControl(m)}
            </div>
            <p className="text-xs text-muted-foreground">Joined {formatDate(m.joinedAt, zones)}</p>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <SettingsTab>
      {/* The line stays until the next result replaces it or the reader dismisses it. */}
      <LiveNotice note={status} onDismiss={() => setStatus(null)} />
      <LoadedSection
        id="members"
        title="Members"
        description="Everyone in this workspace and their workspace role. The primary owner created the workspace; only they can hand that over."
        className="pb-0"
        state={list}
        onRetry={reload}
        loadingLabel="Loading members"
        // The real rows (measured 2026-12-08): 69 px in the table, about 157 px as cards.
        rowClass="h-40 @3xl/settings:h-[69px]"
        inset
        empty={<EmptyState icon={Users} title="No members yet" description="Invite someone from the Invitations tab." />}
        forbidden={<EmptyState icon={Users} title="You can't view members" description="Your role can't see the member list." />}
      >
        {body}
      </LoadedSection>
      <ConfirmDialog
        open={handingOver !== null}
        onOpenChange={(open) => {
          if (open) return;
          setHandingOver(null);
          restoreFocus.current?.();
        }}
        title="Hand over primary ownership?"
        description={
          handingOver
            ? `${handingOver.name ?? handingOver.email} becomes the primary owner and an Owner. You stay an Owner, but they can then change your role or remove you.`
            : ""
        }
        confirmLabel="Hand over"
        // Hand-over loses nothing (you stay an Owner): ink, not red (owner A5).
        confirmVariant="default"
        onConfirm={async () => {
          if (!handingOver) return;
          await settingsApi.transferPrimaryOwner(workspaceId, handingOver.id);
          setStatus({ ok: true, text: `${handingOver.name ?? handingOver.email} is now the primary owner.` });
          reload();
          onRolesChanged();
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          restoreFocus.current?.();
        }}
        title="Remove member?"
        description={
          removing
            ? `${removing.name ?? removing.email} will lose access to this workspace immediately.`
            : ""
        }
        confirmLabel="Remove"
        onConfirm={async () => {
          if (!removing) return;
          await settingsApi.removeMember(workspaceId, removing.id);
          // The row goes away: focus its neighbour (or the heading) now, not the opener; nothing more on close.
          restoreFocus.current?.({ removed: "members-h" });
          restoreFocus.current = null;
          setStatus({ ok: true, text: `${removing.name ?? removing.email} was removed.` });
          reload();
          onRolesChanged();
        }}
      />
    </SettingsTab>
  );
}

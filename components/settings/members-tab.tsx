"use client";

import { useCallback, useDeferredValue, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, Trash2, Users } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect } from "@/components/ui/filter-select";
import { LiveNotice } from "@/components/ui/notice";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import { SearchField } from "@/components/ui/search-field";
import {
  errorMessage,
  settingsApi,
  type Member,
  type MemberStatus,
  type Role,
} from "@/components/settings/api";
import { givableRoles, lastActiveLabel, ownRoleChange } from "@/components/settings/people";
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

const SELF_ROLE = "You can't change your own role.";
const MANAGES_WORKSPACE = "Only someone who manages the workspace can change this.";

type Props = {
  workspaceId: string;
  can: Set<string>;
  roles: Role[];
  onRolesChanged: () => void;
};

type Data = { members: Member[]; me: string; since: string | null };

const nameOf = (m: Member) => m.name ?? m.email;
const initials = (m: Member) =>
  (m.name ?? m.email)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export function MembersTab({ workspaceId, can, roles, onRolesChanged }: Props) {
  // Members belong to the workspace, not a brand: their dates are the viewer's days.
  const { zones } = useBrandTimes(null);
  const fetcher = useCallback(
    () => settingsApi.members(workspaceId).then((d): Data => ({ members: d.members ?? [], me: d.me, since: d.lastActiveSince ?? null })),
    [workspaceId],
  );
  const { state, reload, set } = useLoad(fetcher, { cacheKey: `members:${workspaceId}:-` });
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [handingOver, setHandingOver] = useState<Member | null>(null);
  // An Owner stepping down from their own row: confirmed first, because only an owner can undo it.
  const [steppingDown, setSteppingDown] = useState<{ member: Member; roleId: string } | null>(null);
  // Filters over the loaded list (up to ~500 members, the server's ceiling for an unpaged list).
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const query = useDeferredValue(q.toLowerCase());
  // The confirm dialogs open from code (no trigger), so Radix can't put focus back on close: remember the opener.
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  const openDialog = (open: () => void) => {
    restoreFocus.current = rememberFocus("settings-panel-members");
    open();
  };
  const data = state.kind === "ready" ? state.data : null;
  // The list as it is now, for a role change that resolves after another one (or an Undo): never the list of the
  // render the click came from.
  const latest = useRef(data);
  latest.current = data;
  const router = useRouter();
  const me = data?.me ?? null;
  const iAmPrimary = !!data?.members.some((m) => m.isPrimaryOwner && m.userId === me);
  const manage = can.has("members.manage") && roles.length > 0;
  const givable = givableRoles(roles, can);
  /** They hold workspace.manage and the viewer doesn't: the server refuses a change or a removal. */
  const outOfReach = (m: Member) => !can.has("workspace.manage") && !!roles.find((r) => r.id === m.role.id)?.permissions.includes("workspace.manage");

  // Undo re-sends the old role (last write wins): if someone else changed it meanwhile, Undo overwrites that too.
  // The toast outlives this tab for up to 10 s; the call is then harmless (it only writes that role again).
  async function changeRole(member: Member, roleId: string, offerUndo = true) {
    if (roleId === member.role.id) return;
    setPending(member.id);
    // The last line stays until this one's result replaces it (no jump while the request runs).
    try {
      const { member: updated } = await settingsApi.updateMember(workspaceId, member.id, roleId);
      // The answer is the changed row: put it in place, no second read of the list.
      const now = latest.current;
      if (now && updated) set({ ...now, members: now.members.map((m) => (m.id === updated.id ? updated : m)) });
      else reload();
      const role = roles.find((r) => r.id === roleId);
      const who = nameOf(member);
      // An Owner stepping down can't undo it: only an owner can give ownership back (the server would say 409).
      const leftOwnSeat = member.userId === me && ownRoleChange(member.role.slug, role?.slug) === "stepDown";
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
      onRolesChanged();
      // Your own role is also in the shell (sidebar, permissions), which the server renders: refresh it.
      if (member.userId === me) router.refresh();
    } catch (err) {
      // A refusal (e.g. your own role, member.selfRole) shows the server's reason.
      setStatus({ ok: false, text: errorMessage(err, "Couldn't change the role.") });
    } finally {
      setPending(null);
    }
  }

  function roleControl(m: Member) {
    if (m.isPrimaryOwner)
      return (
        <span className="inline-flex items-center gap-1.5 rounded-badge border border-border px-2 py-0.5 text-xs font-medium text-foreground">
          <Crown aria-hidden className="size-3.5 text-primary" /> Primary owner
        </span>
      );
    if (!manage) return <span className="text-sm text-foreground">{m.role.name}</span>;
    // Your own row: only an Owner may change it, and only to step down (the server refuses anything else).
    const own = m.userId === me;
    const why = own ? (ownRoleChange(m.role.slug, undefined) === "refused" ? SELF_ROLE : null) : outOfReach(m) ? MANAGES_WORKSPACE : null;
    return (
      <div className="flex flex-col gap-1">
        {/* The reason is in the name, not linked by id: a cell renders twice (table and card), and an id can't. */}
        <select
          aria-label={`${own ? `Your role: ${m.role.name}` : `Role for ${nameOf(m)}${why ? `: ${m.role.name}` : ""}`}${why ? `. ${why}` : ""}`}
          value={m.role.id}
          disabled={!!why || pending === m.id}
          onChange={(e) => {
            const roleId = e.target.value;
            const target = roles.find((r) => r.id === roleId);
            // The select is controlled: it shows the current role until the step-down is confirmed; Cancel leaves it.
            if (own && ownRoleChange(m.role.slug, target?.slug) === "stepDown") openDialog(() => setSteppingDown({ member: m, roleId }));
            else void changeRole(m, roleId);
          }}
          className={selectClass}
        >
          {/* The role they have always shows, also one the viewer couldn't give. */}
          {roles.filter((r) => r.id === m.role.id || givable.includes(r)).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {why ? (
          <p aria-hidden className="text-xs text-muted-foreground">
            {why}
          </p>
        ) : null}
      </div>
    );
  }

  function actions(m: Member) {
    const handOver = iAmPrimary && !m.isPrimaryOwner && m.status === "ACTIVE" ? (
      <Button variant="ghost" size="icon" aria-label={`Make ${nameOf(m)} the primary owner`} title="Make primary owner" onClick={() => openDialog(() => setHandingOver(m))} className="text-muted-foreground hover:text-foreground">
        <Crown />
      </Button>
    ) : null;
    const remove = can.has("members.manage") && !m.isPrimaryOwner && !outOfReach(m) ? (
      <Button variant="ghost" size="icon" aria-label={`Remove ${nameOf(m)}`} onClick={() => openDialog(() => setRemoving(m))} className="text-muted-foreground hover:text-destructive">
        <Trash2 />
      </Button>
    ) : null;
    // Crown and bin side by side: a row stays one control tall.
    return handOver || remove ? <div className="flex justify-end gap-1">{handOver}{remove}</div> : null;
  }

  // The list is the card's body; `me` and `since` ride along.
  const list: Load<Member[]> = state.kind === "ready" ? { kind: "ready", data: state.data.members } : state;
  const body = (members: Member[]) => {
    const shown = members.filter(
      (m) =>
        (!query || (m.name ?? "").toLowerCase().includes(query) || m.email.toLowerCase().includes(query)) &&
        (!roleFilter || (roleFilter === "primary" ? m.isPrimaryOwner : m.role.id === roleFilter)) &&
        (!statusFilter || m.status === statusFilter),
    );
    const filtered = !!(q || roleFilter || statusFilter);
    const clear = () => {
      setQ("");
      setRoleFilter("");
      setStatusFilter("");
    };
    const withActions = can.has("members.manage") || iAmPrimary;
    return (
      <div className="flex flex-col gap-4">
        {!can.has("members.manage") ? <p className="text-sm text-muted-foreground">Ask an owner or admin to change roles.</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={q} onChange={setQ} debounceMs={0} label="Search members by name or email" placeholder="Search members" className="flex-1 basis-56" />
          <FilterSelect
            label="Role"
            value={roleFilter}
            onChange={setRoleFilter}
            options={[{ value: "", label: "Any role" }, { value: "primary", label: "Primary owner" }, ...roles.map((r) => ({ value: r.id, label: r.name }))]}
          />
          <FilterSelect
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[{ value: "", label: "Any status" }, ...(Object.keys(STATUS) as MemberStatus[]).map((s) => ({ value: s, label: STATUS[s].label }))]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span role="status" className="tabular-nums">
            {shown.length === members.length ? `${members.length} members` : `${shown.length} of ${members.length} members`}
          </span>
          {filtered ? (
            <>
              {shown.length === 0 ? <span>· No matches</span> : null}
              <button type="button" className="underline underline-offset-2 hover:text-foreground pointer-coarse:min-h-11" onClick={clear}>
                Clear filters
              </button>
            </>
          ) : null}
        </div>
        <ResponsiveTable
          bare
          container="settings"
          at="@3xl"
          head={["Member", "Status", "Role", "Last active", ...(withActions ? [{ label: "Actions", srOnly: true }] : [])]}
          columnClass={["", "", "w-48", "", "w-24"]}
          rowKey={(i) => shown[i]!.id}
          rowLabel={(i) => nameOf(shown[i]!)}
          rows={shown.map((m) => [
            <div key="who" className="flex min-w-0 items-center gap-3">
              <Avatar className="size-8">
                <AvatarFallback className="text-xs font-medium">{initials(m)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{m.name ?? m.email}</p>
                {m.name ? <p className="truncate text-xs text-muted-foreground">{m.email}</p> : null}
              </div>
            </div>,
            <StatusBadge key="status" status={m.status}>{STATUS[m.status].label}</StatusBadge>,
            <div key="role">{roleControl(m)}</div>,
            <div key="active">
              <p className="text-foreground">{lastActiveLabel(m, data?.since ?? null)}</p>
              <p className="text-xs text-muted-foreground">Joined {formatDate(m.joinedAt, zones)}</p>
            </div>,
            ...(withActions ? [<div key="actions">{actions(m)}</div>] : []),
          ])}
        />
      </div>
    );
  };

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
        title={handingOver ? `Make ${nameOf(handingOver)} the primary owner?` : ""}
        description={
          handingOver
            ? `${nameOf(handingOver)} becomes the primary owner and an Owner. You stay an Owner, but they can then change your role or remove you.`
            : ""
        }
        confirmLabel="Hand over"
        // Hand-over loses nothing (you stay an Owner): ink, not red (owner A5).
        confirmVariant="default"
        onConfirm={async () => {
          if (!handingOver) return;
          await settingsApi.transferPrimaryOwner(workspaceId, handingOver.id);
          setStatus({ ok: true, text: `${nameOf(handingOver)} is now the primary owner.` });
          reload();
          onRolesChanged();
        }}
      />
      <ConfirmDialog
        open={steppingDown !== null}
        onOpenChange={(open) => {
          if (open) return;
          setSteppingDown(null);
          restoreFocus.current?.();
        }}
        title={steppingDown ? `Step down to ${roles.find((r) => r.id === steppingDown.roleId)?.name ?? "this role"}?` : ""}
        description="Only an owner can make you Owner again."
        confirmLabel="Step down"
        onConfirm={async () => {
          if (!steppingDown) return;
          await changeRole(steppingDown.member, steppingDown.roleId);
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          restoreFocus.current?.();
        }}
        title={removing ? `Remove ${nameOf(removing)} from this workspace?` : ""}
        description={removing ? `${nameOf(removing)} will lose access to this workspace immediately.` : ""}
        confirmLabel="Remove"
        onConfirm={async () => {
          if (!removing) return;
          await settingsApi.removeMember(workspaceId, removing.id);
          // The row goes away: focus its neighbour (or the heading) now, not the opener; nothing more on close.
          restoreFocus.current?.({ removed: "members-h" });
          restoreFocus.current = null;
          setStatus({ ok: true, text: `${nameOf(removing)} was removed.` });
          reload();
          onRolesChanged();
        }}
      />
    </SettingsTab>
  );
}

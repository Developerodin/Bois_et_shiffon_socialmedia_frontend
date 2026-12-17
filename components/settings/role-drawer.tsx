"use client";

import { useCallback, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { ApiError, errorMessage, settingsApi, type Permission, type Role, type RoleScope } from "@/components/settings/api";
import { alsoNeeds, cantGiveReason, moduleLabel, permissionDiff } from "@/components/settings/permission-groups";
import { Holders } from "@/components/settings/role-card";
import { ConfirmDialog, LoadError, useLoad, type Load } from "@/components/settings/shared";
import { cn } from "@/lib/utils";
import { CLIENT_KEY } from "@/shared";

type Props = {
  workspaceId: string;
  role: Role | null;
  catalog: Load<Permission[]>;
  onRetryCatalog: () => void;
  /** members.read or roles.manage: may list who is affected. */
  canSeeHolders: boolean;
  onClose: () => void;
  /** `text`: what happened, for the tab to read out. */
  onSaved: (text: string) => void;
};

type Draft = { name: string; description: string; selected: Set<string> };
const draftOf = (r: Role | null): Draft => ({ name: r?.name ?? "", description: r?.description ?? "", selected: new Set(r?.permissions ?? []) });
const sameSet = (a: ReadonlySet<string>, b: readonly string[]) => a.size === b.length && b.every((k) => a.has(k));

/** Create or edit a role in a side sheet (full screen below `sm`). Built-ins: permissions only (A21). */
export function RoleDrawer({ workspaceId, role: opened, catalog, onRetryCatalog, canSeeHolders, onClose, onSaved }: Props) {
  const id = useId();
  // Sliding out: the parent is told (and takes the drawer away) once that has ended.
  const [closing, setClosing] = useState(false);
  // The version being edited: the opened one, or theirs after "Use their version".
  const [base, setBase] = useState(opened);
  const [draft, setDraft] = useState(() => draftOf(opened));
  const [scope, setScope] = useState<RoleScope>(opened?.scope ?? "PROJECT");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  /** Someone saved this role while it was open (409 role.stale): their version. */
  const [theirs, setTheirs] = useState<Role | null>(null);
  // What the editor may give: their workspace permissions, as the server checks (no project).
  const mineFetcher = useCallback(() => settingsApi.myPermissions(workspaceId, null).then((d) => new Set(d.permissions ?? [])), [workspaceId]);
  const mine = useLoad(mineFetcher);
  const builtIn = !!base?.isSystem;

  const dirty = base
    ? draft.name.trim() !== base.name || draft.description.trim() !== (base.description ?? "") || !sameSet(draft.selected, base.permissions)
    : draft.name.trim() !== "" || draft.description.trim() !== "" || draft.selected.size > 0;
  useUnsavedGuard(dirty && !closing, { label: "the role" });
  const [askDiscard, setAskDiscard] = useState(false);
  /** Cancel, Escape, the close button or a click outside: unsaved changes ask first. */
  function requestClose() {
    if (dirty) setAskDiscard(true);
    else setClosing(true);
  }

  // The client key only on a project role: on a workspace role it makes nobody a client, so the server refuses adding it.
  const visible = catalog.kind === "ready" ? catalog.data.filter((p) => (scope === "WORKSPACE" ? p.key !== CLIENT_KEY || !!base?.permissions.includes(CLIENT_KEY) : p.scope === "PROJECT")) : [];
  const allowed = new Set(visible.map((p) => p.key));
  const permissions = [...draft.selected].filter((k) => allowed.has(k));
  // A key the saved role already holds needs no giving (the server checks only keys being added): anyone editing the
  // role may untick it, and tick it back. Except workspace.manage: taking it off would demote the people who hold the role.
  const reasonOf = ({ key }: Permission) =>
    mine.state.kind === "ready" && (key === "workspace.manage" || !base?.permissions.includes(key)) ? cantGiveReason(key, mine.state.data) : null;
  const needle = q.trim().toLowerCase();
  const groups = new Map<string, Permission[]>();
  for (const p of visible) {
    // A key the server keeps on this role: no checkbox (so the module toggle leaves it alone); it stays in what is sent.
    if (base?.fixedPermissions?.includes(p.key)) continue;
    if (needle && !p.description.toLowerCase().includes(needle) && !p.key.includes(needle)) continue;
    groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
  }
  const diff = base ? permissionDiff(base.permissions, permissions) : [];
  // The save would put the client key on a project role people hold: say what it does to them before it is saved.
  const makesClients = !!base && base.scope === "PROJECT" && (base.peopleCount ?? 0) > 0 && !base.permissions.includes(CLIENT_KEY) && permissions.includes(CLIENT_KEY);
  const [affectedShown, setAffectedShown] = useState(false);
  if (diff.length && !affectedShown) setAffectedShown(true);

  function setSelected(update: (s: Set<string>) => void) {
    setDraft((d) => {
      const next = new Set(d.selected);
      update(next);
      return { ...d, selected: next };
    });
  }

  async function save(expectedUpdatedAt = base?.updatedAt) {
    if (!builtIn && !draft.name.trim()) {
      setNameError("Give the role a name.");
      return;
    }
    setNameError(null);
    setBusy(true);
    setError(null);
    try {
      if (base) {
        const body = builtIn ? { permissions } : { name: draft.name.trim(), description: draft.description.trim(), permissions }; // "" clears it
        // Only when the server sent updatedAt (an older one would ignore it).
        await settingsApi.updateRole(workspaceId, base.id, expectedUpdatedAt ? { ...body, expectedUpdatedAt } : body);
      } else {
        await settingsApi.createRole(workspaceId, { name: draft.name.trim(), description: draft.description.trim() || undefined, scope, permissions });
      }
      onSaved(base ? `The role ${builtIn ? base.name : draft.name.trim()} was saved.` : `The role ${draft.name.trim()} was created.`);
      setClosing(true);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === "role.stale") {
        const role = (err.data as { role?: Role } | undefined)?.role;
        if (role) return setTheirs(role);
      }
      if (err instanceof ApiError && err.status === 404 && base) {
        toast({ title: "This role was deleted.", tone: "warning" });
        onSaved("");
        setClosing(true);
        return;
      }
      setError(errorMessage(err, "Couldn't save the role."));
    }
  }

  function takeTheirs() {
    if (!theirs) return;
    setBase(theirs);
    setDraft(draftOf(theirs));
    setTheirs(null);
  }

  return (
    <>
      <Sheet open={!closing} onOpenChange={(open) => (open ? undefined : requestClose())}>
        <SheetContent side="right" onCloseAutoFocus={() => closing && onClose()} className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
          <SheetHeader className="border-b border-border px-6 py-4 text-left">
            <SheetTitle className="font-display font-medium">{base ? `Edit ${base.name}` : "New role"}</SheetTitle>
            <SheetDescription>Choose what people with this role may do.</SheetDescription>
          </SheetHeader>
          <form
            id={`${id}-form`}
            tabIndex={-1}
            className="flex min-h-0 flex-1 flex-col"
            // Enter in the permission search filters; it never saves.
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.target as HTMLElement).getAttribute("type") === "search") e.preventDefault();
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="@container/role flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
              {theirs ? (
                <Notice
                  tone="warning"
                  title="Someone changed this role while you were editing."
                  action={
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={takeTheirs}>Use their version</Button>
                      <Button type="button" size="sm" disabled={busy} onClick={() => void save(theirs.updatedAt)}>Overwrite with mine</Button>
                    </div>
                  }
                >
                  <StaleDiff theirs={theirs} name={builtIn ? theirs.name : draft.name.trim()} description={builtIn ? (theirs.description ?? "") : draft.description.trim()} permissions={permissions} />
                </Notice>
              ) : null}
              {builtIn ? (
                <p className="text-sm text-muted-foreground">Built-in role: its name can&apos;t change.</p>
              ) : (
                <>
                  <Field label="Name" error={nameError}>
                    {({ id: fid, describedBy, invalid }) => (
                      <Input id={fid} aria-describedby={describedBy} aria-invalid={invalid} value={draft.name} maxLength={60} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
                    )}
                  </Field>
                  <Field label="Description (optional)">
                    {({ id: fid, describedBy }) => (
                      <Textarea id={fid} aria-describedby={describedBy} className="min-h-16" maxLength={240} value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} />
                    )}
                  </Field>
                </>
              )}
              {base ? null : (
                <SegmentedRadios
                  label="Used for"
                  name={`${id}-scope`}
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: "WORKSPACE", label: "Workspace" },
                    { value: "PROJECT", label: "Project" },
                  ]}
                />
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SearchField value={q} onChange={setQ} label="Search permissions" placeholder="Search permissions" debounceMs={0} className="flex-1 basis-56" />
                <span className="text-xs text-muted-foreground" aria-live="polite">{permissions.filter((k) => !base?.fixedPermissions?.includes(k)).length} selected</span>
              </div>
              {catalog.kind === "loading" || mine.state.kind === "loading" ? (
                <p className="text-sm text-muted-foreground" aria-busy="true">Loading permissions…</p>
              ) : catalog.kind !== "ready" ? (
                <LoadError message="Couldn't load the permission list." onRetry={onRetryCatalog} />
              ) : mine.state.kind !== "ready" ? (
                <LoadError message="Couldn't load your permissions." onRetry={mine.reload} />
              ) : groups.size === 0 ? (
                <p className="text-sm text-muted-foreground">No permission matches “{q.trim()}”.</p>
              ) : (
                [...groups.entries()].map(([category, perms]) => {
                  // All / some / none over the keys the editor can give, so the toggle never sticks on keys they can't.
                  // The client key is left out: it turns the role's people into clients, so only its own checkbox ticks it.
                  const own = perms.filter((p) => p.key !== CLIENT_KEY);
                  const givable = own.filter((p) => !reasonOf(p));
                  const givableOn = givable.filter((p) => draft.selected.has(p.key)).length;
                  const anyOn = own.some((p) => draft.selected.has(p.key));
                  const state = givable.length && givableOn === givable.length ? "true" : anyOn ? "mixed" : "false";
                  return (
                    <fieldset key={category} className="rounded-xl border border-border p-4">
                      <legend className="sr-only">{moduleLabel(category)}</legend>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={state}
                        // Ticks only the keys shown that the editor can give: say so when that isn't all of them.
                        aria-label={moduleLabel(category) + (needle ? ", the permissions found" : givable.length && givable.length < own.length ? ", the permissions you can give" : "")}
                        disabled={givable.length === 0}
                        // Off because every key under it is: the first one's line says why.
                        aria-describedby={givable.length === 0 && own[0] ? `${id}-${own[0].key}-note` : undefined}
                        onClick={() => setSelected((s) => givable.forEach((p) => (state === "true" ? s.delete(p.key) : s.add(p.key))))}
                        className="mb-3 inline-flex items-center gap-2.5 text-sm font-medium disabled:opacity-60 pointer-coarse:min-h-11"
                      >
                        <span aria-hidden="true" className={cn("grid size-4 place-items-center rounded-sm border border-input text-[10px] leading-none", state !== "false" && "border-primary bg-primary text-primary-foreground")}>
                          {state === "true" ? "✓" : state === "mixed" ? "–" : ""}
                        </span>
                        {moduleLabel(category)}
                      </button>
                      <div className="grid gap-3 @md/role:grid-cols-2">
                        {perms.map((p) => {
                          const reason = reasonOf(p);
                          const hint = alsoNeeds(p.key, draft.selected);
                          const noteId = `${id}-${p.key}-note`;
                          return (
                            <div key={p.key} className="flex items-start gap-2.5 text-sm">
                              <input
                                id={`${id}-${p.key}`}
                                type="checkbox"
                                checked={draft.selected.has(p.key)}
                                disabled={!!reason}
                                aria-describedby={reason || hint ? noteId : undefined}
                                onChange={() => setSelected((s) => (s.has(p.key) ? s.delete(p.key) : s.add(p.key)))}
                                className="mt-0.5 size-4 shrink-0 accent-primary disabled:opacity-60"
                              />
                              <div className="min-w-0">
                                <label htmlFor={`${id}-${p.key}`} className={cn(reason && "text-muted-foreground")}>
                                  {p.description}
                                </label>
                                {reason || hint ? <p id={noteId} className="mt-0.5 text-xs text-muted-foreground">{reason ?? hint}</p> : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </fieldset>
                  );
                })
              )}
              {base && affectedShown ? (
                // Stays mounted once shown (hidden while nothing changes), so ticking a key back doesn't refetch the holders.
                <section aria-labelledby={`${id}-affected`} className={cn("flex flex-col gap-2", !diff.length && "hidden")}>
                  <h3 id={`${id}-affected`} className="text-sm font-medium">Before you save</h3>
                  <DiffLines diff={diff} />
                  {makesClients ? (
                    <p className="text-sm">People with this role will become clients: their approvals count as the client&apos;s, and they stop seeing the team&apos;s tasks.</p>
                  ) : null}
                  {canSeeHolders ? <Holders workspaceId={workspaceId} roleId={base.id} title="Who is affected" /> : null}
                </section>
              ) : null}
            </div>
            <div className="flex flex-col gap-2 border-t border-border px-6 py-4">
              <p role="alert" className="text-sm text-destructive empty:hidden">{error}</p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={requestClose} disabled={busy}>Cancel</Button>
                <Button type="submit" disabled={busy || catalog.kind !== "ready" || !!theirs}>
                  {busy ? "Saving…" : base ? "Save changes" : "Create role"}
                </Button>
              </div>
            </div>
          </form>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={askDiscard}
        onOpenChange={setAskDiscard}
        returnFocus={{ fallbackId: `${id}-form` }}
        title="Discard your changes to this role?"
        description="What you changed here won't be saved."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onConfirm={async () => setClosing(true)}
      />
    </>
  );
}

/** Their saved version against what you would save: name, description and permissions, each only when it differs. */
function StaleDiff({ theirs, name, description, permissions }: { theirs: Role; name: string; description: string; permissions: string[] }) {
  const quote = (s: string) => (s ? `“${s}”` : "none");
  const lines = [
    theirs.name !== name ? `Name: theirs ${quote(theirs.name)}, yours ${quote(name)}` : null,
    (theirs.description ?? "") !== description ? `Description: theirs ${quote(theirs.description ?? "")}, yours ${quote(description)}` : null,
  ].filter((l): l is string => !!l);
  const diff = permissionDiff(theirs.permissions, permissions);
  if (!lines.length && !diff.length) return <p className="text-sm text-muted-foreground">Their version matches yours.</p>;
  return (
    <div className="flex flex-col gap-0.5">
      {lines.map((l) => (
        <p key={l} className="text-sm">{l}</p>
      ))}
      {diff.length ? <DiffLines diff={diff} from="Theirs" /> : null}
    </div>
  );
}

function DiffLines({ diff, from }: { diff: ReturnType<typeof permissionDiff>; from?: string }) {
  if (!diff.length) return <p className="text-sm text-muted-foreground">No permission changes.</p>;
  return (
    <ul className="space-y-0.5 text-sm">
      {diff.map((m) => (
        <li key={m.category}>
          <span className="text-muted-foreground">{m.label}:</span>
          {m.added.length ? ` ${from ? "you add" : "adds"} ${m.added.join(", ")}` : ""}
          {m.added.length && m.removed.length ? ";" : ""}
          {m.removed.length ? ` ${from ? "you remove" : "removes"} ${m.removed.join(", ")}` : ""}
        </li>
      ))}
    </ul>
  );
}

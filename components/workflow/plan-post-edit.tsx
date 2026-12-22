"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { isRunCancelled } from "@/components/languages/languages";
import { errorMessage, type Connection } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import { Button } from "@/components/ui/button";
import { editPlannedPost } from "@/components/workflow/api";
import { ProductPicker, type PickedProduct } from "@/components/workflow/product-picker";
import { accountChoices, draftOnlyBlocked, FIRST_ACCOUNT, firstAccountPost, noProductNote, planPostChange } from "@/lib/workflow";
import { MAX_IDEA_PRODUCTS, type WorkflowPostView, type WorkflowProductView, type WorkflowView } from "@/shared";

/**
 * What the plan's review needs to edit its posts (REVIEW_PLAN, agents.run): the workflow, the products the review
 * names, the brand's connections (null: the role can't read them; undefined: still loading), which post's editor is
 * open (one at a time) and whether a post is being saved. Approve waits while either is so (workflow-panel).
 */
export type PlanEdit = {
  base: string; w: WorkflowView; products: Map<string, WorkflowProductView>; conns: Connection[] | null | undefined;
  openId: string | null; setOpenId: (id: string | null) => void; saving: boolean; setSaving: (s: boolean) => void;
};

const asPicked = (p: WorkflowProductView): PickedProduct => ({ id: p.id, title: p.name, imageUrl: p.imageUrl, sku: p.sku });

/**
 * A planned post's Change and Remove, and its editor once Change is pressed. Remove asks first (ConfirmDialog: Keep or
 * Escape closes it and focus goes back to Remove; a failure shows in it; once removed, focus goes to the dialog).
 */
export function PlanPostControls({ post, edit }: { post: WorkflowPostView; edit: PlanEdit }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement | null>(null);
  const open = edit.openId === post.id;
  // Escape closes only the confirmation. The workflow's own dialog also takes Escape (nested Radix dialogs here both
  // close on it), so it is caught first, on the window, while the confirmation is open.
  useEffect(() => {
    if (!confirming) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      setConfirming(false);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [confirming]);

  async function save(change: NonNullable<ReturnType<typeof planPostChange>>) {
    setBusy(true);
    edit.setSaving(true);
    setError(null);
    try {
      await editPlannedPost(edit.base, edit.w.id, { action: "change-post", postId: post.id, ...change });
      edit.setOpenId(null);
    } catch (e) {
      if (!isRunCancelled(e)) setError(errorMessage(e, "Couldn't save the change. Try again."));
    } finally {
      setBusy(false);
      edit.setSaving(false);
    }
  }
  // Thrown errors stay in the confirmation, which shows them.
  async function remove() {
    edit.setSaving(true);
    try {
      await editPlannedPost(edit.base, edit.w.id, { action: "remove-post", postId: post.id });
    } finally {
      edit.setSaving(false);
    }
  }

  return (
    <>
      {!open && (
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" onClick={() => { setError(null); edit.setOpenId(post.id); }} disabled={edit.saving} aria-label={`Change ${post.title}`}>Change</Button>
          <Button ref={removeButton} size="sm" variant="ghost" onClick={(e) => { setError(null); dialog.current = e.currentTarget.closest<HTMLElement>('[role="dialog"]'); setConfirming(true); }} disabled={edit.saving} aria-label={`Remove ${post.title} from the plan`}>Remove</Button>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Remove this post from the plan?"
        description={`"${post.title}" won't be written. The rest of the plan stays as it is.`}
        confirmLabel="Remove"
        cancelLabel="Keep"
        onConfirm={remove}
        // Opened from code (no Radix trigger): focus goes back to Remove on Keep or Escape, and to the workflow's dialog
        // once the post is removed (its Remove goes with it; this also runs when the row unmounts with it open).
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const button = removeButton.current;
          if (button?.isConnected) button.focus();
          else dialog.current?.focus();
        }}
      />
      {open && <PlanPostEditor post={post} edit={edit} busy={busy} onSave={(change) => void save(change)} onClose={() => { setError(null); edit.setOpenId(null); }} />}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </>
  );
}

/** A post's products (by the workflow's mode) and account, saved together; only what changed is sent. */
function PlanPostEditor({ post, edit, busy, onSave, onClose }: {
  post: WorkflowPostView; edit: PlanEdit; busy: boolean; onSave: (change: NonNullable<ReturnType<typeof planPostChange>>) => void; onClose: () => void;
}) {
  const mode = edit.w.input.productMode;
  const [picked, setPicked] = useState<PickedProduct[]>(() => post.productIds.flatMap((id) => { const p = edit.products.get(id); return p ? [asPicked(p)] : []; }));
  const choices = accountChoices(edit.conns ?? null, post.channel, post.connectionId, edit.w.input.targets, useFeatureOn("multi-account"));
  const [account, setAccount] = useState<string>(post.connectionId ?? "");
  const keepAccount = draftOnlyBlocked(post, edit.w.review?.posts ?? []);
  // The account goes only when it could be chosen here (the role reads connections and the channel has accounts).
  const change = planPostChange(post, picked.map((p) => p.id), choices ? account || null : undefined);
  const chosen = (edit.w.input.productIds ?? []).flatMap((id) => { const p = edit.products.get(id); return p ? [p] : []; });
  const full = picked.length >= MAX_IDEA_PRODUCTS;

  return (
    <div className="mt-1 flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3">
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1 text-xs font-medium">Products, up to {MAX_IDEA_PRODUCTS}</legend>
        {mode === "none" ? (
          <p className="text-xs text-muted-foreground">This workflow makes brand posts: no products.</p>
        ) : mode === "manual" ? (
          <>
            <p className="text-xs text-muted-foreground">Only the products you chose for this workflow; each post keeps at least one.</p>
            <ul className="flex flex-col">
              {chosen.map((p) => {
                const on = picked.some((x) => x.id === p.id);
                return (
                  <li key={p.id}>
                    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={on} disabled={(!on && full) || (on && picked.length === 1)} onChange={() => setPicked(on ? picked.filter((x) => x.id !== p.id) : [...picked, asPicked(p)])} />
                      <span className="min-w-0 truncate">{p.name}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <ProductPicker base={edit.base} value={picked} onChange={(next) => setPicked(next.map((p) => ({ id: p.id, title: p.title, imageUrl: p.imageUrl, sku: p.sku })))} max={MAX_IDEA_PRODUCTS} fullNote="the most one post takes" />
        )}
        {mode !== "none" && !picked.length && <p className="text-xs text-muted-foreground">{noProductNote(mode)}</p>}
      </fieldset>

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium">Account</span>
        {choices ? (
          <select value={account} onChange={(e) => setAccount(e.target.value)} className="h-9 rounded-control border border-control bg-background px-2 text-sm pointer-coarse:h-11">
            {choices.map((c) => <option key={c.id} value={c.id} disabled={!c.usable}>{c.label}</option>)}
            {/* With no account the post stays a draft, unless its channel's target goes out from the first active account
                (firstAccountPost: draft only is per target, so this post can't be made draft only on its own there). Off while
                another account has this idea's post on this network (draftOnlyBlocked): the server refuses that pair. */}
            <option value="" disabled={keepAccount}>{firstAccountPost(edit.w.input, post.channel) ? FIRST_ACCOUNT : keepAccount ? "Draft only: not while another account has this idea's post" : "Draft only: nothing publishes it on its own"}</option>
          </select>
        ) : (
          <span className="text-xs text-muted-foreground">
            {edit.conns === undefined ? "Loading your accounts…" : edit.conns === null ? "Your role can't see the connected accounts, so the account stays as it is." : "Posted by hand: no account to choose."}
          </span>
        )}
      </label>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {!change && <span className="mr-auto text-xs text-muted-foreground">Nothing changed yet.</span>}
        <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>Close</Button>
        <Button size="sm" onClick={() => change && onSave(change)} disabled={busy || !change}>
          {busy && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
          Save
        </Button>
      </div>
    </div>
  );
}

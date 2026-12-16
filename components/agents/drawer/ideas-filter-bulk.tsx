"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { SnoozeMenu } from "@/components/agents/drawer/idea-card";
import { filterConfirmText, filterGroupText, type IdeaActionBody } from "@/components/agents/drawer/idea-actions";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ideasFilterParams, type IdeasFilter } from "@/lib/ideas-filter";
import { IDEA_FILTER_BULK_MAX, IDEA_REASON_MAX, type IdeaFilterPreview, type IdeaFilterResult, type IdeaTab } from "@/shared";

type Item = { label: string; body: IdeaActionBody };

/**
 * The menu's items: the bulk bar's rules for the tab; on Window passed only Archive, then Dismiss (both final). Snooze
 * is the bulk bar's own snooze menu beside it (filterCanSnooze), with its date picker.
 */
export function filterBulkItems(tab: IdeaTab, expired: boolean): Item[] {
  if (expired) return [{ label: "Archive all", body: { action: "archive" } }, { label: "Dismiss all", body: { action: "dismiss" } }];
  return [
    ...(tab !== "shortlisted" ? [{ label: "Shortlist all", body: { action: "shortlist" } as IdeaActionBody }] : []),
    ...(tab !== "review" ? [{ label: "Move all back to review", body: { action: "restore" } as IdeaActionBody }] : []),
    { label: "Dismiss all", body: { action: "dismiss" } },
    { label: "Archive all", body: { action: "archive" } },
  ];
}
/** As the bulk bar: the server snoozes only open ideas, so not from History. */
export const filterCanSnooze = (tab: IdeaTab, expired: boolean) => !expired && tab !== "history";

/** A refused preview or apply, in words: over the cap, a limit (the server says which and when), or the error. */
function problemText(e: unknown): string {
  if (e instanceof ApiError && e.status === 422 && typeof (e.data as { count?: unknown })?.count === "number") return `More than ${IDEA_FILTER_BULK_MAX} match (${(e.data as { count: number }).count}): narrow the filters`;
  if (e instanceof ApiError && e.status === 429) return (e.data as { detail?: string })?.detail ?? "Too many requests: try again in a minute";
  return errorMessage(e, "Couldn't change these ideas. Try again.");
}

type Confirm = { body: IdeaActionBody; count: number; digest: string; was?: number };

/**
 * "All n matching…": one action on every idea these filters match (POST opportunities/bulk-filter), up to
 * IDEA_FILTER_BULK_MAX. Choosing an item previews the group (count and digest), then an inline confirm names the
 * action, the count and the group in words; Apply sends the count and digest back, so the server changes exactly that
 * group or answers that it changed (the confirm then shows the new count to confirm again). `onDone`: the answer, for
 * the list (hide, read again, offer Undo unless final).
 */
export function IdeasFilterBulk({ base, filter, product, total, zone, onDone }: { base: string; filter: IdeasFilter; /** The product filter's title. */ product?: string; total: number; zone: string; onDone: (body: IdeaActionBody, r: IdeaFilterResult, expected: number, final: boolean) => void }) {
  const tab = filter.status as IdeaTab;
  const final = filter.kind === "expired";
  const group = filterGroupText(filter, product);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const applyRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const describedBy = useId();
  /** Closes the confirm and puts focus back on the menu button, so keyboard and screen-reader users keep their place. */
  const close = () => {
    setConfirm(null);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };
  const send = (body: IdeaActionBody, more: Record<string, unknown>) =>
    request<IdeaFilterPreview | IdeaFilterResult>(`${base}/opportunities/bulk-filter`, { method: "POST", body: JSON.stringify({ filter: Object.fromEntries(ideasFilterParams(filter)), ...body, ...more }) });

  // Focus when the confirm opens or its count changes: Apply, but Cancel (the least destructive) when it can't be
  // undone or none can take it.
  useEffect(() => {
    if (confirm) (confirm.count && !final ? applyRef : cancelRef).current?.focus();
  }, [confirm, final]);
  // Another tab or filter is another group: a confirm for the old one goes.
  const key = JSON.stringify(ideasFilterParams(filter));
  useEffect(() => {
    setConfirm(null);
    setProblem(null);
  }, [key]);

  const choose = async (body: IdeaActionBody) => {
    setBusy(true);
    setProblem(null);
    setReason("");
    try {
      const p = (await send(body, { preview: true })) as IdeaFilterPreview;
      setConfirm({ body, count: p.count, digest: p.digest });
    } catch (e) {
      setConfirm(null);
      setProblem(problemText(e));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!confirm) return;
    const body: IdeaActionBody = confirm.body.action === "dismiss" && reason.trim() ? { action: "dismiss", reason: reason.trim() } : confirm.body;
    setBusy(true);
    setProblem(null);
    try {
      const r = (await send(body, { expectCount: confirm.count, digest: confirm.digest })) as IdeaFilterResult;
      close();
      onDone(body, r, confirm.count, final);
    } catch (e) {
      const d = e instanceof ApiError ? (e.data as { count?: unknown; digest?: unknown }) : null;
      if (e instanceof ApiError && e.status === 409 && typeof d?.count === "number" && typeof d.digest === "string") setConfirm({ ...confirm, count: d.count, digest: d.digest, was: confirm.count });
      else setProblem(problemText(e));
    } finally {
      setBusy(false);
    }
  };

  const text = confirm && filterConfirmText(confirm.body.action, confirm.count, group, final, confirm.was);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button ref={triggerRef} type="button" disabled={busy} className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground disabled:opacity-50 pointer-coarse:min-h-11">
            All {total} matching… <ChevronDown aria-hidden className="size-3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {filterBulkItems(tab, final).map((it) => (
            <DropdownMenuItem key={it.label} onSelect={() => void choose(it.body)}>{it.label}</DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {filterCanSnooze(tab, final) && <SnoozeMenu title={`all ${total} matching`} label="Snooze all" disabled={busy} busy={false} zone={zone} onSnooze={(until) => void choose({ action: "snooze", until })} />}
      {problem && <span role="alert" className="basis-full text-destructive">{problem}</span>}
      {confirm && text && (
        <div
          role="alertdialog"
          aria-label="Change all matching ideas"
          aria-describedby={`${describedBy}-q${text.note ? ` ${describedBy}-n` : ""}`}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            close();
          }}
          className="flex basis-full flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2 text-foreground">
          <span id={`${describedBy}-q`}>{text.question}</span>
          {text.note && <span id={`${describedBy}-n`} className="text-muted-foreground">{text.note}</span>}
          {confirm.body.action === "dismiss" && confirm.count > 0 && (
            <Input aria-label="Why dismiss these? (optional, helps Scout)" placeholder="Why? (optional)" value={reason} maxLength={IDEA_REASON_MAX} onChange={(e) => setReason(e.target.value)} className="h-8 w-56" />
          )}
          <Button ref={applyRef} size="sm" onClick={() => void apply()} disabled={busy || confirm.count === 0}>
            {busy ? "Working…" : `Apply to ${confirm.count}`}
          </Button>
          <Button ref={cancelRef} size="sm" variant="ghost" onClick={close}>Cancel</Button>
        </div>
      )}
    </>
  );
}

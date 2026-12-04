"use client";

import { useCallback, useState } from "react";
import { CRM_LIMITS, MESSAGE_MEDIA, type MessageMedium } from "@/shared";
import type { LoggedMessage } from "@/components/crm/api";
import { MEDIUM_LABEL } from "@/components/crm/follow-ups/labels";
import type { BrandTimes } from "@/components/shell/brand-zone";
import { selectClass } from "@/components/settings/shared";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { checkWall, instantOf, wallIn, zoneShort } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";

/** A message being logged, as typed. `when`: a wall time ("YYYY-MM-DDTHH:mm") in the brand's zone. */
export type MessageDraft = { fromCustomer: boolean; medium: MessageMedium; when: string; text: string };
/** Now in the brand's `zone`; no time while the zone is unknown (one made in another zone would be read wrong later). */
export const newMessageDraft = (zone: string | undefined, now = new Date()): MessageDraft => ({ fromCustomer: true, medium: "EMAIL", when: zone ? wallIn(now, zone) : "", text: "" });
/** The draft as sent, or null while the text, the date or the brand's zone is missing, or the time is one the zone skips. */
export function messageBody(d: MessageDraft, zone: string | undefined): LoggedMessage | null {
  const at = zone ? instantOf(d.when, zone) : null;
  return at && d.text.trim() ? { fromCustomer: d.fromCustomer, medium: d.medium, text: d.text.trim(), sentAt: at.toISOString() } : null;
}

/**
 * A message draft: the edits over newMessageDraft, so a "when" not yet touched follows the brand's zone once it is read
 * instead of keeping a time made before it. `reset` starts afresh.
 */
export function useMessageDraft(zone: string | undefined) {
  const [edits, setEdits] = useState<Partial<MessageDraft>>({});
  const draft = { ...newMessageDraft(zone), ...edits };
  const edit = useCallback((p: Partial<MessageDraft>) => setEdits((e) => ({ ...e, ...p })), []);
  const reset = useCallback(() => setEdits({}), []);
  return { draft, edit, reset };
}

/** The line every log form shows: logging records what happened elsewhere and sends nothing. */
export const NOTHING_SENT = "This only records what was said elsewhere. Nothing is sent to the customer.";

/**
 * Who wrote, how, when and what: the fields of a logged message (inside the caller's form). "When" is typed in the brand's
 * zone (`times`), labelled with it, with the viewer's own time under it when their clock differs; it waits for the zone.
 */
export function MessageFields({ idPrefix, draft, onEdit, times }: { idPrefix: string; draft: MessageDraft; onEdit(patch: Partial<MessageDraft>): void; times: BrandTimes }) {
  const { zone } = times;
  const check = zone && draft.when ? checkWall(draft.when, zone) : null;
  const yours = check?.ok ? times.hint(check.at.toISOString()) : null;
  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-wrap items-center gap-4 text-sm">
        <legend className="mb-1.5 text-muted-foreground">Who wrote it</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name={`${idPrefix}-from`} checked={draft.fromCustomer} onChange={() => onEdit({ fromCustomer: true })} />
          The customer
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name={`${idPrefix}-from`} checked={!draft.fromCustomer} onChange={() => onEdit({ fromCustomer: false })} />
          We did
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">How</span>
          <select className={cn(selectClass, "w-auto pointer-coarse:h-11")} value={draft.medium} onChange={(e) => onEdit({ medium: e.target.value as MessageMedium })}>
            {MESSAGE_MEDIA.map((m) => (
              <option key={m} value={m}>
                {MEDIUM_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">When{zone ? ` (${zoneShort(zone, check?.ok ? check.at : new Date())})` : ""}</span>
          <Input type="datetime-local" value={draft.when} max={zone ? wallIn(new Date(), zone) : undefined} disabled={!zone} onChange={(e) => onEdit({ when: e.target.value })} required />
          {yours ? <span className="text-xs text-muted-foreground">{yours}</span> : null}
          {check && !check.ok && check.reason === "gap" ? <span className="text-xs text-destructive">The clocks skip this time there. Pick another.</span> : null}
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">What was said</span>
        <Textarea value={draft.text} onChange={(e) => onEdit({ text: e.target.value })} maxLength={CRM_LIMITS.message} rows={3} required />
      </label>
      <p className="text-xs text-muted-foreground">{NOTHING_SENT}</p>
    </div>
  );
}

"use client";

import { Check, ChevronRight, ExternalLink, LoaderCircle, MoreHorizontal, Undo2, X } from "lucide-react";
import type { TranslatedIdea } from "@/components/languages/languages";
import { plannableNow } from "@/components/agents/drawer/idea-actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Opportunity } from "@/components/workspace/content-panels";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { safeHttpUrl } from "@/shared";

const DECISION: Record<Opportunity["decision"], string> = { RECOMMEND: "Recommended", HOLD: "Scout advises hold", REJECT: "Scout advises skip" };
const STATUS: Partial<Record<Opportunity["status"], string>> = { SHORTLISTED: "Shortlisted", DISMISSED: "Dismissed", PLANNED: "Planned" };

export type LegacyIdeaCardProps = {
  o: Opportunity;
  /** The machine translation shown instead of the original, if the person asked for it. */
  t?: TranslatedIdea;
  canSelect: boolean;
  selected: boolean;
  onToggle: () => void;
  canDecide: boolean;
  canRead: boolean;
  /** `${id}:${status}` of the change in flight, any idea's. */
  deciding: string | null;
  onSet: (status: "NEW" | "SHORTLISTED" | "DISMISSED") => void;
  translating: boolean;
  onTranslate: () => void;
  onShowOriginal: () => void;
  postId?: string;
  onOpenPost: (id: string) => void;
  onOpenPosts?: () => void;
};

/**
 * The idea card before the Scout ideas redesign, shown while the flag `scout-ideas` is off (IdeaCard when it is on).
 * ponytail: delete with the flag.
 */
export function LegacyIdeaCard({ o, t, canSelect, selected, onToggle, canDecide, canRead, deciding, onSet, translating, onTranslate, onShowOriginal, postId, onOpenPost }: LegacyIdeaCardProps) {
  const title = t?.title ?? o.title;
  const sources = o.sources.flatMap((s) => {
    const u = safeHttpUrl(s.url);
    return u ? [{ ...s, u }] : [];
  });
  const busy = (s: string) => deciding === `${o.id}:${s}`;
  return (
    <li className="flex gap-3 px-4 py-3">
      {canSelect && plannableNow(o, Date.now()) ? (
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`Select ${title}`}
          className="mt-1 size-4 shrink-0 accent-primary"
        />
      ) : canSelect ? (
        <span aria-hidden className="w-4 shrink-0" />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <StatusBadge status={o.decision}>{DECISION[o.decision]}</StatusBadge>
          {STATUS[o.status] && <StatusBadge quiet status={o.status === "DISMISSED" ? "REJECTED" : o.status === "PLANNED" ? "APPROVED" : "AWAITING_APPROVAL"}>{STATUS[o.status]}</StatusBadge>}
          {o.timing && <span className="text-muted-foreground">{o.timing}</span>}
        </div>
        <p className="break-words text-sm font-medium">{title}</p>
        <p className="line-clamp-2 break-words text-sm text-muted-foreground">{t?.summary ?? o.summary}</p>
        {o.channels.length > 0 && (
          <ul aria-label="Platforms" className="flex flex-wrap gap-1">
            {o.channels.map((c) => (
              <li key={c} className="rounded-badge border border-border px-2 py-0.5 text-xs text-muted-foreground">
                {CHANNEL_LABEL[c] ?? c}
              </li>
            ))}
          </ul>
        )}
        {t && <p className="text-xs text-muted-foreground">Machine translation</p>}
        <details className="group text-xs">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded py-0.5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
            Why
          </summary>
          <div className="flex flex-col gap-1.5 pl-4 pt-1 text-muted-foreground">
            <p className="break-words">{t?.reason ?? o.reason}</p>
            {o.angle && (
              <p className="break-words">
                <span className="font-medium text-foreground">Angle: </span>
                {o.angle}
              </p>
            )}
            {sources.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {sources.slice(0, 5).map((s) => (
                  <li key={s.u.href} className="min-w-0">
                    <a href={s.u.href} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 underline-offset-2 hover:text-foreground hover:underline">
                      <span className="truncate">{s.title || s.u.hostname}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {o.status === "PLANNED" ? (
            postId ? (
              <Button size="sm" onClick={() => onOpenPost(postId)}>Open post</Button>
            ) : (
              <span className="text-xs text-muted-foreground">Planned: its posts are on the calendar.</span>
            )
          ) : canDecide && o.status === "NEW" ? (
            <>
              {/* Held by a workflow (its review, or a stopped step): it can't be shortlisted or planned here. */}
              {o.inWorkflow ? (
                <span className="text-xs text-muted-foreground">Waiting in a workflow</span>
              ) : (
                <Button size="sm" onClick={() => onSet("SHORTLISTED")} disabled={!!deciding}>
                  {busy("SHORTLISTED") ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Check aria-hidden />}
                  {busy("SHORTLISTED") ? "Shortlisting…" : "Shortlist"}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => onSet("DISMISSED")} disabled={!!deciding}>
                {busy("DISMISSED") ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <X aria-hidden />}
                {busy("DISMISSED") ? "Dismissing…" : "Dismiss"}
              </Button>
            </>
          ) : canDecide ? (
            <>
              {o.inWorkflow && <span className="text-xs text-muted-foreground">Waiting in a workflow</span>}
              <Button size="sm" variant={o.status === "SHORTLISTED" ? "secondary" : "ghost"} onClick={() => onSet("NEW")} disabled={!!deciding}>
                <Undo2 aria-hidden /> {busy("NEW") ? "Moving…" : "Back to review"}
              </Button>
            </>
          ) : o.inWorkflow ? (
            <span className="text-xs text-muted-foreground">Waiting in a workflow</span>
          ) : null}
          {/* Translate is an AI call behind agents.read: a client reviewer doesn't get it. */}
          {canRead && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" aria-label={`More for ${title}`} disabled={translating}>
                  {translating ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <MoreHorizontal aria-hidden />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {t ? (
                  <DropdownMenuItem onSelect={onShowOriginal}>Show original</DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={onTranslate}>Translate</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </li>
  );
}

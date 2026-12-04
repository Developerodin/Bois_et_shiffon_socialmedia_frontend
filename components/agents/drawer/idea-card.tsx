"use client";

import { useId, useState } from "react";
import { Check, ChevronDown, ExternalLink, LoaderCircle, MoreHorizontal, Undo2, X } from "lucide-react";
import type { TranslatedIdea } from "@/components/languages/languages";
import { Thumb } from "@/components/products/thumb";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import { CHANNEL_LABEL, type Opportunity } from "@/components/workspace/content-panels";
import { foundAgo, selectable } from "@/components/agents/drawer/drawer-lists";
import { IDEA_SIGNAL_LABEL, productName, safeHttpUrl } from "@/shared";

const DECISION: Record<Opportunity["decision"], string> = { RECOMMEND: "Recommended", HOLD: "Scout advises hold", REJECT: "Scout advises skip" };
const STATUS: Partial<Record<Opportunity["status"], string>> = { SHORTLISTED: "Shortlisted", DISMISSED: "Dismissed", PLANNED: "Planned" };
type Decision = "NEW" | "SHORTLISTED" | "DISMISSED";

export type IdeaCardProps = {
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
  onSet: (status: Decision) => void;
  translating: boolean;
  onTranslate: () => void;
  onShowOriginal: () => void;
  postId?: string;
  onOpenPost: (id: string) => void;
  /** A planned idea whose post isn't known here: "See them on the calendar" instead of a note. */
  onOpenPosts?: () => void;
};

/**
 * One idea, compact: signals, timing and age, title, three lines, its product, platforms and the decision buttons.
 * Details opens the rest: the whole summary, why Scout suggests it, each product's reason, sources and Scout's advice.
 */
export function IdeaCard({ o, t, canSelect, selected, onToggle, canDecide, canRead, deciding, onSet, translating, onTranslate, onShowOriginal, postId, onOpenPost, onOpenPosts }: IdeaCardProps) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const title = t?.title ?? o.title;
  const summary = t?.summary ?? o.summary;
  const products = o.products ?? [];
  const signals = o.signals ?? [];
  const first = products[0];
  const sources = o.sources.flatMap((s) => {
    const u = safeHttpUrl(s.url);
    return u ? [{ ...s, u }] : [];
  });
  const busy = (s: string) => deciding === `${o.id}:${s}`;
  const age = o.createdAt ? foundAgo(o.createdAt, Date.now()) : null;

  return (
    <li className="flex gap-3 rounded-xl border border-border bg-card p-3">
      {canSelect && selectable(o) ? (
        // A 44px hit area around the 16px box on touch screens.
        <label className="-m-2 flex size-8 shrink-0 cursor-pointer items-start justify-center p-2 pointer-coarse:size-11">
          <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Select ${title}`} className="size-4 accent-primary" />
        </label>
      ) : canSelect ? (
        <span aria-hidden className="w-4 shrink-0" />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {signals.slice(0, 2).map((s) => (
            <span key={s.key} className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">
              {IDEA_SIGNAL_LABEL[s.key]}
            </span>
          ))}
          {o.decision === "REJECT" && <StatusBadge status="REJECT">{DECISION.REJECT}</StatusBadge>}
          {STATUS[o.status] && <StatusBadge quiet status={o.status === "DISMISSED" ? "REJECTED" : o.status === "PLANNED" ? "APPROVED" : "AWAITING_APPROVAL"}>{STATUS[o.status]}</StatusBadge>}
          {o.timing && <span className="text-muted-foreground">{o.timing}</span>}
          {age && <span className="text-muted-foreground">· {age}</span>}
        </div>
        <p className="break-words text-sm font-medium">{title}</p>
        <p className={`break-words text-sm text-muted-foreground ${open ? "" : "line-clamp-3"}`}>{summary}</p>
        {first && (
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <Thumb url={first.imageUrl} />
            <span className="min-w-0 truncate">
              <span className="font-medium">{productName(first.title)}</span>
              {first.sku && <span className="text-muted-foreground"> · SKU {first.sku}</span>}
              {products.length > 1 && <span className="text-muted-foreground"> · +{products.length - 1} more</span>}
            </span>
          </div>
        )}
        {o.channels.length > 0 && (
          <ul aria-label="Platforms" className="flex flex-wrap gap-1">
            {o.channels.map((c) => (
              <li key={c} className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                {CHANNEL_LABEL[c] ?? c}
              </li>
            ))}
          </ul>
        )}
        {t && <p className="text-xs text-muted-foreground">Machine translation</p>}
        {open && (
          <div id={detailsId} className="flex flex-col gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
            <p className="break-words">
              <span className="font-medium text-foreground">Why: </span>
              {t?.reason ?? o.reason}
            </p>
            {o.angle && (
              <p className="break-words">
                <span className="font-medium text-foreground">Angle: </span>
                {o.angle}
              </p>
            )}
            {signals.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {signals.map((s) => (
                  <li key={s.key} className="break-words">
                    <span className="font-medium text-foreground">{IDEA_SIGNAL_LABEL[s.key]}: </span>
                    {s.because}
                  </li>
                ))}
              </ul>
            )}
            {products.length > 0 && (
              <ul aria-label="Products" className="flex flex-col gap-1.5">
                {products.map((p) => (
                  <li key={p.id} className="flex min-w-0 items-start gap-2">
                    <Thumb url={p.imageUrl} />
                    <span className="min-w-0 break-words">
                      <span className="font-medium text-foreground">{productName(p.title)}</span>
                      {p.sku && <> · SKU {p.sku}</>}
                      {p.reason && <span className="block">{p.reason}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p>
              <span className="font-medium text-foreground">Scout&rsquo;s advice: </span>
              {DECISION[o.decision]}
            </p>
            {sources.length > 0 && (
              <ul aria-label="Sources" className="flex flex-wrap gap-x-3 gap-y-1">
                {sources.slice(0, 5).map((s) => (
                  <li key={s.u.href} className="min-w-0 max-w-full">
                    <a href={s.u.href} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 underline-offset-2 hover:text-foreground hover:underline">
                      <span className="truncate">{s.title || s.u.hostname}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {o.status === "PLANNED" ? (
            postId ? (
              <Button size="sm" onClick={() => onOpenPost(postId)}>Open post</Button>
            ) : onOpenPosts ? (
              <Button size="sm" variant="secondary" onClick={onOpenPosts}>See them on the calendar</Button>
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
          <Button size="sm" variant="ghost" aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => setOpen((v) => !v)} className="ml-auto">
            <ChevronDown aria-hidden className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
            {open ? "Less" : "Details"}
          </Button>
          {/* Translate is an AI call behind agents.read: a client reviewer doesn't get it. */}
          {canRead && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" aria-label={`More for ${title}`} disabled={translating}>
                  {translating ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <MoreHorizontal aria-hidden />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {t ? <DropdownMenuItem onSelect={onShowOriginal}>Show original</DropdownMenuItem> : <DropdownMenuItem onSelect={onTranslate}>Translate</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </li>
  );
}

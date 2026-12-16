"use client";

import { memo, useEffect, useId, useRef, useState } from "react";
import { AlarmClock, Archive, CalendarPlus, Check, ChevronDown, ExternalLink, LoaderCircle, MoreHorizontal, Undo2, X } from "lucide-react";
import type { TranslatedIdea } from "@/components/languages/languages";
import { TrackIdeaLink } from "@/components/calendar/track-idea-link";
import { Thumb } from "@/components/products/thumb";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Opportunity } from "@/components/workspace/content-panels";
import { CHANNEL_LABEL, channelIcon } from "@/lib/post-labels";
import { compactDate, compactMarks, ideaFoundAgo } from "@/components/agents/drawer/drawer-lists";
import { ideaPickable, ideaView, plannableNow, snoozeBounds, type IdeaActionBody } from "@/components/agents/drawer/idea-actions";
import { IDEA_SIGNAL_LABEL, IDEA_SNOOZE_PRESETS, productName, safeHttpUrl, type IdeaActionKey, type IdeaSnoozePreset } from "@/shared";

const DECISION: Record<Opportunity["decision"], string> = { RECOMMEND: "Recommended", HOLD: "Scout advises hold", REJECT: "Scout advises skip" };
const STATUS: Partial<Record<Opportunity["status"], string>> = { SHORTLISTED: "Shortlisted", DISMISSED: "Dismissed", PLANNED: "Planned", ARCHIVED: "Archived", EXPIRED: "Window passed", SNOOZED: "Snoozed" };
const STATUS_TONE: Partial<Record<Opportunity["status"], string>> = { DISMISSED: "REJECTED", PLANNED: "APPROVED", EXPIRED: "REJECTED" };
const PRESET_TEXT: Record<IdeaSnoozePreset, string> = { tomorrow: "Until tomorrow", next_week: "Until next week" };
const BUSY_TEXT: Record<IdeaActionKey, string> = { shortlist: "Shortlisting…", restore: "Moving…", dismiss: "Dismissing…", snooze: "Snoozing…", archive: "Archiving…" };

export type IdeaCardProps = {
  o: Opportunity;
  /** The machine translation shown instead of the original, if the person asked for it. */
  t?: TranslatedIdea;
  /** The person may select ideas; the checkbox shows on the cards they can pick (ideaPickable, by canDecide and canPlan). */
  canSelect: boolean;
  /** May plan (agents.run): a planner picks the ideas Plan can take. */
  canPlan?: boolean;
  selected: boolean;
  /** Callbacks take the idea's id, so the list passes one stable function to every card (the cards are memoised). */
  onToggle: (id: string) => void;
  canDecide: boolean;
  canRead: boolean;
  /** This card's action in flight; `locked`: another card's is (its buttons wait). */
  busy: IdeaActionKey | null;
  locked?: boolean;
  onAction: (id: string, body: IdeaActionBody) => void;
  /** "Plan post", the main button of an idea that can be planned now; Shortlist stays beside it for later. Stable, as the others. */
  onPlan?: (id: string) => void;
  /**
   * The idea lifecycle's controls (Scout's drawer): Snooze, Archive, "Needs a re-check" with Keep as is, and every
   * status's label. Off (the Ideas panel): Shortlist, Dismiss, Back to review and Keep as is.
   */
  lifecycle?: boolean;
  translating: boolean;
  onTranslate: (id: string) => void;
  onShowOriginal: (id: string) => void;
  /** The post to open for a planned idea (else the row's own postIds). */
  postId?: string;
  onOpenPost: (id: string) => void;
  /** A planned idea whose post isn't known here: "See them on the calendar" instead of a note. */
  onOpenPosts?: () => void;
  /** Brand-zone time text ("Tue 9 Dec, 09:00 · 13:30 your time") and the brand's zone, for a snooze. */
  fmt?: (iso: string, style?: "date" | "dayTime") => string;
  zone?: string;
  /** Keyboard (the list's roving focus): 0 for the card Tab lands on, -1 for the others; unset, the card isn't focusable. */
  tabIndex?: number;
  onFocusCard?: (id: string) => void;
  /** The list's Z key opened this card's Snooze menu; `onSnoozeMenuClosed` when it closes (picked or Escape). */
  snoozeMenuOpen?: boolean;
  onSnoozeMenuClosed?: (id: string) => void;
  /**
   * One line per idea (Scout's drawer, Lines): marks, title, dates, Shortlist and Dismiss; the rest of the line opens the
   * full card ("Less" goes back). No product picture (non-Shopify images load at full size).
   */
  compact?: boolean;
  /**
   * Review mode (one idea at a time): a `<div>` root instead of the list's `<li>`, the details open with no Details
   * toggle, the title an `<h3 tabIndex={-1}>` review focuses after each move, the action row sticky at the bottom
   * (above the bulk bar) with 44 px buttons in thirds on a narrow drawer. Never compact.
   */
  mode?: "review";
};

/**
 * Snooze: Tomorrow, Next week, or a day (tomorrow to IDEA_SNOOZE_MAX_DAYS ahead in the brand's zone).
 * `keyOpen`: opened from the keyboard (the list's Z) rather than its button; `onKeyClose` when that menu closes. Then
 * closing it (Escape, a pick) or cancelling the date gives focus back to `returnFocus` (the card), not the button,
 * unless focus already moved on in the list (the card left it and the next one took focus).
 */
export function SnoozeMenu({ title, disabled, busy, zone, onSnooze, label = "Snooze", keyOpen = false, onKeyClose, returnFocus }: { title: string; disabled: boolean; busy: boolean; zone: string; onSnooze: (until: IdeaSnoozePreset | string) => void; label?: string; keyOpen?: boolean; onKeyClose?: () => void; returnFocus?: () => HTMLElement | null }) {
  const [picking, setPicking] = useState(false);
  const [pointerOpen, setPointerOpen] = useState(false);
  const byKey = useRef(false);
  if (keyOpen) byKey.current = true;
  const backToCard = () => {
    const card = returnFocus?.();
    const active = document.activeElement;
    // The card is gone (its snooze took it out of the tab) or focus is already on another card: leave it there.
    if (card?.isConnected && !(active && active !== document.body && card.parentElement?.contains(active) && !card.contains(active))) card.focus();
  };
  const bounds = snoozeBounds(zone, new Date());
  const [day, setDay] = useState(bounds.min);
  const fieldId = useId();
  if (picking) {
    return (
      <form
        className="flex flex-wrap items-center gap-2"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          setPicking(false);
          backToCard();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (day >= bounds.min && day <= bounds.max) {
            setPicking(false);
            onSnooze(day);
          }
        }}
      >
        <label htmlFor={fieldId} className="sr-only">Snooze {title} until</label>
        <Input id={fieldId} type="date" value={day} min={bounds.min} max={bounds.max} onChange={(e) => setDay(e.target.value)} className="h-8 w-auto" required autoFocus />
        <Button size="sm" type="submit" disabled={disabled}>Snooze</Button>
        <Button size="sm" variant="ghost" type="button" onClick={() => (setPicking(false), backToCard())}>Cancel</Button>
      </form>
    );
  }
  return (
    <DropdownMenu
      open={keyOpen || pointerOpen}
      onOpenChange={(open) => {
        setPointerOpen(open);
        if (!open && keyOpen) onKeyClose?.();
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" disabled={disabled} aria-label={`${label} ${title}`}>
          {busy ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <AlarmClock aria-hidden />}
          {busy ? BUSY_TEXT.snooze : label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={(e) => {
          if (!byKey.current) return;
          byKey.current = false;
          e.preventDefault();
          backToCard();
        }}
      >
        {IDEA_SNOOZE_PRESETS.map((p) => (
          <DropdownMenuItem key={p} onSelect={() => onSnooze(p)}>{PRESET_TEXT[p]}</DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => ((byKey.current = false), setPicking(true))}>Pick a date…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * One idea, compact: signals, timing and age, title, three lines, its product, platforms and the decision buttons.
 * Details opens the rest: the whole summary, why Scout suggests it, each product's reason, sources and Scout's advice.
 * With `lifecycle`: what each status allows (idea-actions.ts ideaView), Snooze, Archive and Keep as is.
 */
function IdeaCardView({ o, t, canSelect, canPlan = false, selected, onToggle, canDecide, canRead, busy, locked = false, onAction, onPlan, lifecycle = false, translating, onTranslate, onShowOriginal, postId, onOpenPost, onOpenPosts, fmt, zone, tabIndex, onFocusCard, snoozeMenuOpen = false, onSnoozeMenuClosed, compact: compactProp = false, mode }: IdeaCardProps) {
  const review = mode === "review";
  const compact = compactProp && !review;
  const self = useRef<HTMLElement>(null);
  const [openState, setOpen] = useState(false);
  const open = review || openState;
  // In Lines, opening swaps the line for the full card (and Less back), which unmounts the button just pressed: focus
  // goes to the new one (Less, or the line). Only after this card's own button (`refocus`), never on a mount, a new
  // page or the Lines switch; and the list's Enter, which clicks the button with focus on the card, leaves it there.
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    if (document.activeElement !== self.current) self.current?.querySelector<HTMLElement>("[data-idea-expand]")?.focus();
  }, [open]);
  // The list's Z on a line: open the full card, whose Snooze menu then opens from the key. An effect, not a render
  // condition: the menu's "Pick a date…" closes the dropdown (onKeyClose) and keeps its form in the same card.
  useEffect(() => {
    if (compact && snoozeMenuOpen) setOpen(true);
  }, [compact, snoozeMenuOpen]);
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
  const now = Date.now();
  const age = ideaFoundAgo(o, now);
  // Scout often writes just "Evergreen" as the timing, which the signal beside it already says.
  const timing = o.timing?.trim().toLowerCase() === "evergreen" && signals.slice(0, 2).some((s) => s.key === "evergreen") ? null : o.timing;
  const view = ideaView(o, now);
  // Without the lifecycle, the panel's three actions only.
  const actions = new Set(lifecycle ? view.actions : view.actions.filter((a) => a === "shortlist" || a === "restore" || a === "dismiss"));
  const disabled = locked || busy !== null;
  // Also a planned idea whose posts were all cancelled (the server plans it again).
  const planIt = onPlan && canDecide && (plannableNow(o, now) || (view.kind === "planned" && o.postIds?.length === 0)) ? () => onPlan(o.id) : null;
  const act = (body: IdeaActionBody) => onAction(o.id, body);
  const btn = (key: IdeaActionKey, text: string, icon: React.ReactNode, variant: "default" | "secondary" | "ghost" = "ghost") => (
    <Button size="sm" variant={variant} onClick={() => act({ action: key } as IdeaActionBody)} disabled={disabled}>
      {busy === key ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : icon}
      {busy === key ? BUSY_TEXT[key] : text}
    </Button>
  );
  const plannedPost = postId ?? o.postIds?.[0];
  // The primary buttons per reading; the rest of the actions go in More.
  const primary: IdeaActionKey[] =
    view.kind === "review" ? ["shortlist", "snooze", "dismiss"]
    : view.kind === "refresh" ? ["restore", "snooze", "dismiss"]
    : view.kind === "expired" ? ["dismiss"]
    : ["restore", "snooze"];
  const shown = primary.filter((a) => actions.has(a));
  const more = [...actions].filter((a) => !shown.includes(a) && (a === "archive" || a === "dismiss" || a === "shortlist"));
  const statusText = view.kind === "refresh" ? null : view.kind === "expired" ? STATUS.EXPIRED : view.kind === "review" ? null : STATUS[o.status];
  const pickBox = canSelect && ideaPickable(o, { decide: canDecide, plan: canPlan }, now) ? (
    // A 44px hit area around the 16px box on touch screens.
    <label className={`-m-2 flex size-8 shrink-0 cursor-pointer justify-center p-2 pointer-coarse:size-11 ${compact && !open ? "items-center" : "items-start"}`}>
      <input type="checkbox" data-idea-select checked={selected} onChange={() => onToggle(o.id)} aria-label={`Select ${title}`} className="size-4 accent-primary" />
    </label>
  ) : canSelect ? (
    <span aria-hidden className="w-4 shrink-0" />
  ) : null;
  const rowProps = {
    "data-idea-id": o.id,
    // The actions the list's keys may take on this card (S, Z, D): what it offers this person.
    "data-idea-actions": canDecide ? [...actions].join(" ") : "",
    tabIndex,
    onFocus: onFocusCard ? (e: React.FocusEvent<HTMLElement>) => e.target === e.currentTarget && onFocusCard(o.id) : undefined,
    "aria-label": tabIndex !== undefined ? title : undefined,
  };

  if (compact && !open) {
    // Wide: up to 4 marks and the dates beside the title. Narrow drawer or phone: 2 marks, the dates on a second line.
    // A step on the drawer body's @container, never the window's: under 28rem (@max-md), as the narrowest drawer is
    // 400 px and @max-sm (under 24rem) would never fire.
    const wide = compactMarks(o.channels, 4);
    const all = wide.marks.length + wide.more;
    const dates = compactDate(o, view.kind === "snoozed" ? "snoozed" : "review", now, zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone).join(" · ");
    const iconBtn = (key: "shortlist" | "dismiss", icon: React.ReactNode, word: string) => (
      <Button size="icon" variant={key === "shortlist" ? "secondary" : "ghost"} aria-label={`${word} ${title}`} onClick={() => act({ action: key })} disabled={disabled} className="size-8 shrink-0 pointer-coarse:size-11">
        {busy === key ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : icon}
      </Button>
    );
    return (
      <li {...rowProps} ref={self as React.RefObject<HTMLLIElement>} className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {pickBox}
        {/* Named title first (the marks and dates follow); no aria-controls: there is nothing to point at until it opens. */}
        <button
          type="button"
          data-idea-expand
          aria-expanded={false}
          aria-label={[title, dates, all > 0 ? `platforms: ${wide.label}` : ""].filter(Boolean).join(", ")}
          onClick={() => {
            refocus.current = true;
            setOpen(true);
          }}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
          {all > 0 && (
            <span aria-hidden className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
              {wide.marks.map((m, i) => (
                <m.icon key={m.channel} className={`size-3.5 shrink-0${i >= 2 ? " @max-md:hidden" : ""}`} />
              ))}
              {wide.more > 0 && <span className="@max-md:hidden">+{wide.more}</span>}
              {all > 2 && <span className="hidden @max-md:inline">+{all - 2}</span>}
            </span>
          )}
          <span className="flex min-w-0 flex-1 items-baseline gap-2 @max-md:flex-col @max-md:gap-0">
            <span className="min-w-0 max-w-full truncate text-sm font-medium">{title}</span>
            {dates && <span className="shrink-0 text-xs text-muted-foreground">{dates}</span>}
          </span>
        </button>
        {view.kind === "planned" ? (
          <span className="shrink-0 text-xs text-muted-foreground">Planned</span>
        ) : view.kind === "held" ? (
          <span className="shrink-0 text-xs text-muted-foreground">Waiting in a workflow</span>
        ) : canDecide ? (
          <>
            {/* Two buttons fit beside the title on a narrow drawer; there the line opens the card, whose main button it is. */}
            {planIt && (
              <Button size="icon" aria-label={`Plan post: ${title}`} onClick={planIt} disabled={disabled} className="size-8 shrink-0 pointer-coarse:size-11 @max-md:hidden">
                <CalendarPlus aria-hidden />
              </Button>
            )}
            {actions.has("shortlist") && iconBtn("shortlist", <Check aria-hidden />, "Shortlist")}
            {actions.has("dismiss") && iconBtn("dismiss", <X aria-hidden />, "Dismiss")}
          </>
        ) : null}
      </li>
    );
  }

  const Root = review ? "div" : "li";
  return (
    <Root {...rowProps} ref={self as React.RefObject<HTMLLIElement & HTMLDivElement>} className="flex gap-3 rounded-xl border border-border bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {pickBox}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {view.kind === "refresh" && <StatusBadge status="AWAITING_APPROVAL">Needs a re-check</StatusBadge>}
          {signals.slice(0, 2).map((s) => (
            <span key={s.key} className="rounded-badge bg-muted px-2 py-0.5 font-medium text-foreground">
              {IDEA_SIGNAL_LABEL[s.key]}
            </span>
          ))}
          {o.decision === "REJECT" && <StatusBadge status="REJECT">{DECISION.REJECT}</StatusBadge>}
          {statusText && <StatusBadge quiet status={STATUS_TONE[view.kind === "expired" ? "EXPIRED" : o.status] ?? "AWAITING_APPROVAL"}>{statusText}</StatusBadge>}
          {timing && <span className="text-muted-foreground">{timing}</span>}
          {/* The dot only joins the age to the timing text before it; badges are pills and need none. */}
          {age && <span className="text-muted-foreground">{timing ? `· ${age}` : age}</span>}
        </div>
        {review ? (
          <h3 tabIndex={-1} data-review-title className="break-words text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">{title}</h3>
        ) : (
          <p className="break-words text-sm font-medium">{title}</p>
        )}
        <p className={`break-words text-sm text-muted-foreground ${open ? "" : "line-clamp-3"}`}>{summary}</p>
        {lifecycle && view.kind === "snoozed" && o.snoozedUntil && (
          <p className="text-xs text-muted-foreground">Back in To review {fmt ? fmt(o.snoozedUntil, "dayTime") : new Date(o.snoozedUntil).toLocaleString()}</p>
        )}
        {view.kind === "refresh" && (
          <p className="text-xs text-muted-foreground">Scout found this a while ago. Keep it as is if it still holds, or dismiss it.</p>
        )}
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
              <li key={c} className="flex items-center gap-1 rounded-badge border border-border px-2 py-0.5 text-xs text-muted-foreground">
                <ChipMark channel={c} />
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
            {lifecycle && o.dismissReason && o.status === "DISMISSED" && (
              <p className="break-words">
                <span className="font-medium text-foreground">Dismissed because: </span>
                {o.dismissReason}
              </p>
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
        {/* Review: sticky above the bulk bar while the idea scrolls; on a narrow drawer, 44 px buttons in thirds. */}
        <div className={review ? "sticky bottom-[var(--ideas-bar-h,0px)] z-[1] -mx-3 -mb-3 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-border bg-card px-3 py-2 @max-md:[&>*]:flex-1 @max-md:[&_button]:min-h-11 @max-md:[&_button]:w-full" : "flex flex-wrap items-center gap-2 pt-0.5"}>
          {planIt && <span><Button size="sm" onClick={planIt} disabled={disabled} aria-label={`Plan post: ${title}`}><CalendarPlus aria-hidden /> Plan post</Button></span>}
          {view.kind === "planned" ? (
            planIt ? (
              <span className="text-xs text-muted-foreground">Its posts were cancelled.</span>
            ) : plannedPost ? (
              <Button size="sm" onClick={() => onOpenPost(plannedPost)}>Open post</Button>
            ) : onOpenPosts ? (
              <Button size="sm" variant="secondary" onClick={onOpenPosts}>See them on the calendar</Button>
            ) : (
              <span className="text-xs text-muted-foreground">Planned: its posts are on the calendar.</span>
            )
          ) : view.kind === "held" ? (
            // Held by a workflow (its review, or a stopped step): it can't be shortlisted or planned here.
            <span className="text-xs text-muted-foreground">Waiting in a workflow</span>
          ) : canDecide ? (
            <>
              {shown.map((a) =>
                a === "shortlist" ? <span key={a}>{btn("shortlist", "Shortlist", <Check aria-hidden />, planIt ? "secondary" : "default")}</span>
                : a === "restore" ? <span key={a}>{btn("restore", view.kind === "refresh" ? "Keep as is" : "Back to review", view.kind === "refresh" ? <Check aria-hidden /> : <Undo2 aria-hidden />, view.kind === "refresh" ? "default" : view.kind === "shortlisted" ? "secondary" : "ghost")}</span>
                : a === "dismiss" ? <span key={a}>{btn("dismiss", "Dismiss", <X aria-hidden />)}</span>
                : a === "snooze" ? <SnoozeMenu key={a} title={title} disabled={disabled} busy={busy === "snooze"} zone={zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} onSnooze={(until) => act({ action: "snooze", until })} label={view.kind === "snoozed" ? "Snooze again" : "Snooze"} keyOpen={snoozeMenuOpen} onKeyClose={() => onSnoozeMenuClosed?.(o.id)} returnFocus={() => self.current} />
                : null,
              )}
              {/* Past its window and not marked Expired yet (or dismissed, archived): only Dismiss or Archive is left. */}
              {o.status !== "EXPIRED" && !!o.validUntil && Date.parse(o.validUntil) <= now && <span className="text-xs text-muted-foreground">Its window has passed.</span>}
            </>
          ) : null}
          {view.kind === "planned" && <TrackIdeaLink id={o.id} title={title} />}
          {!review && <Button size="sm" variant="ghost" data-idea-expand aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => {
              if (compact) refocus.current = true;
              setOpen((v) => !v);
            }} className="ml-auto">
            <ChevronDown aria-hidden className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
            {open ? "Less" : "Details"}
          </Button>}
          {/* Translate is an AI call behind agents.read: a client reviewer doesn't get it. */}
          {(canRead || (canDecide && more.length > 0)) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" aria-label={`More for ${title}`} disabled={translating}>
                  {translating || (busy !== null && !shown.includes(busy)) ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <MoreHorizontal aria-hidden />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canDecide && more.map((a) => (
                  <DropdownMenuItem key={a} disabled={disabled} onSelect={() => act({ action: a } as IdeaActionBody)}>
                    {a === "archive" ? <Archive aria-hidden /> : a === "dismiss" ? <X aria-hidden /> : <Check aria-hidden />}
                    {a === "archive" ? "Archive" : a === "dismiss" ? "Dismiss" : "Shortlist"}
                  </DropdownMenuItem>
                ))}
                {canDecide && more.length > 0 && canRead && <DropdownMenuSeparator />}
                {canRead && (t ? <DropdownMenuItem onSelect={() => onShowOriginal(o.id)}>Show original</DropdownMenuItem> : <DropdownMenuItem onSelect={() => onTranslate(o.id)}>Translate</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </Root>
  );
}

/**
 * Re-render a card only when its idea or its own state changed (plan review, performance M5): the list polls and each
 * answer is new objects, so the idea is compared by the fields the card shows, the rest by identity (the lists pass
 * stable callbacks). A field the card newly shows must be added here, or the card keeps showing its old value.
 * The row's other fields (angle, reason, channels, sources, dates) change with its updatedAt on the server; a product's
 * SKU, photo and reason come from the catalogue and show on the card's next re-render.
 */
export function sameCard(a: IdeaCardProps, b: IdeaCardProps): boolean {
  for (const k of Object.keys(a) as (keyof IdeaCardProps)[]) if (k !== "o" && a[k] !== b[k]) return false;
  if (Object.keys(a).length !== Object.keys(b).length) return false;
  const x = a.o;
  const y = b.o;
  return x === y || (
    x.id === y.id && x.status === y.status && x.updatedAt === y.updatedAt && x.inWorkflow === y.inWorkflow && x.snoozedUntil === y.snoozedUntil &&
    x.validUntil === y.validUntil && x.title === y.title && x.summary === y.summary && x.timing === y.timing && (x.postIds ?? []).join() === (y.postIds ?? []).join() &&
    x.dismissReason === y.dismissReason &&
    (x.signals ?? []).map((s) => s.key).join() === (y.signals ?? []).map((s) => s.key).join() &&
    JSON.stringify((x.products ?? []).map((p) => [p.id, p.title])) === JSON.stringify((y.products ?? []).map((p) => [p.id, p.title]))
  );
}

export const IdeaCard = memo(IdeaCardView, sameCard);

/** A channel chip's network mark, in its own colours; the chip's text names the channel. */
function ChipMark({ channel }: { channel: string }) {
  const Mark = channelIcon(channel);
  return (
    <span aria-hidden className="shrink-0">
      <Mark className="size-3.5" />
    </span>
  );
}

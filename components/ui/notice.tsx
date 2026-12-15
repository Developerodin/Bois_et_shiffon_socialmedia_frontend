import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  info: { role: "note", Icon: Info, box: "border-border bg-muted", icon: "text-muted-foreground" },
  warning: { role: "note", Icon: TriangleAlert, box: "border-warning/40 bg-warning/10", icon: "text-warning-ink" },
  ok: { role: "status", Icon: CircleCheck, box: "border-success/40 bg-success/10", icon: "text-success" },
  error: { role: "alert", Icon: CircleAlert, box: "border-destructive/40 bg-destructive/5", icon: "text-destructive" },
} as const;

/**
 * One bordered notice for the app: a line the reader should see, with an icon so colour is never the only cue.
 * "info" for something expected, "warning" for something lacking (both notes), "ok" for a result that worked (a status),
 * "error" for one that failed (an alert). `title`: a bold line with `children` muted under it; without one, `children` is
 * the message itself. `action` only where the app can fix it; `onDismiss` adds a close button.
 * `announce={false}` drops the role, for a box whose words are announced elsewhere (LiveNotice): never a live region
 * inside another. A result line that comes and goes (a save's outcome) is a LiveNotice, not a Notice.
 */
export function Notice({
  tone = "info",
  title,
  children,
  action,
  onDismiss,
  announce = true,
}: {
  tone?: keyof typeof TONES;
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
  announce?: boolean;
}) {
  const t = TONES[tone];
  return (
    <div role={announce ? t.role : undefined} className={cn("flex flex-wrap items-start gap-3 rounded-inset border px-4 py-3 text-sm", t.box)}>
      <t.Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", t.icon)} />
      {/* With a title or an action, the text keeps 16rem and the action wraps under it on a narrow screen; a bare message
          just shrinks beside its icon (in a phone card, 16rem would push the icon onto a line of its own). */}
      <div className={title || action ? "min-w-[min(100%,16rem)] flex-1" : "min-w-0 flex-1"}>
        {title ? (
          <>
            <p className="font-medium">{title}</p>
            <div className="mt-0.5 text-muted-foreground text-pretty">{children}</div>
          </>
        ) : (
          <div className="text-pretty">{children}</div>
        )}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
      {onDismiss ? (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="-m-2 grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * A result line that comes and goes (a role changed, an invitation sent, a request refused). Two screen-reader live
 * regions stay mounted, so each new line is heard: `status` (polite) for an ok line, `alert` (assertive) for an error.
 * They hold only `note.text`; the visible box under them has no role of its own (no nested live regions) and can carry
 * more (`children`, e.g. a share link) that is shown but not read out. The line stays until the next one replaces it
 * or the reader dismisses it (`onDismiss`).
 */
export function LiveNotice({
  note,
  onDismiss,
  className,
  children,
}: {
  note: { ok: boolean; text: string } | null;
  onDismiss?: () => void;
  /** On the box's wrapper, only while a line shows (e.g. spacing under it). */
  className?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <span role="status" className="sr-only">{note?.ok ? note.text : ""}</span>
      <span role="alert" className="sr-only">{note && !note.ok ? note.text : ""}</span>
      {note ? (
        <div className={className}>
          <Notice tone={note.ok ? "ok" : "error"} announce={false} onDismiss={onDismiss}>
            {note.text}
            {children}
          </Notice>
        </div>
      ) : null}
    </>
  );
}

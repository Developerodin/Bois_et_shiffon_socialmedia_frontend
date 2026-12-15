import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  icon: LucideIcon;
  title: string;
  description: string;
  eyebrow?: string;
  size?: "default" | "hero";
  className?: string;
  /** h1 when the empty state is the whole page. */
  headingLevel?: "h1" | "h2";
  /** Leave out the icon tile when the page shows its own artwork. */
  hideIcon?: boolean;
  /** The one next step, under the description (a primary Button, or a small form). */
  action?: ReactNode;
  /**
   * "card": a solid card surface instead of the dashed outline, for an empty pane beside other cards (ListDetail).
   * "bare": no box at all, for an empty list inside a card or a panel.
   */
  variant?: "dashed" | "card" | "bare";
  /** An id for the heading, for focus to land on (useListSelection's closed() when nothing is left). */
  headingId?: string;
};

export function EmptyState({
  icon: Icon,
  title,
  description,
  eyebrow,
  size = "default",
  className,
  headingLevel: Heading = "h2",
  hideIcon = false,
  action,
  variant = "dashed",
  headingId,
}: Props) {
  const hero = size === "hero";
  const bare = variant === "bare";
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-start",
        bare ? "gap-2" : "gap-4 rounded-card border border-border",
        variant === "card" && "bg-card shadow-sm",
        variant === "dashed" && "border-dashed",
        !bare && (hero ? "surface-glow px-8 py-16 sm:px-12 sm:py-24" : "px-6 py-10"),
        className,
      )}
    >
      {hideIcon ? null : bare ? (
        <Icon aria-hidden="true" className="size-5 text-muted-foreground" />
      ) : (
        <span
          className={cn(
            "inline-flex items-center justify-center rounded-full border border-border bg-muted text-primary",
            hero ? "size-12" : "size-10",
          )}
          aria-hidden="true"
        >
          <Icon className={hero ? "size-5" : "size-4"} />
        </span>
      )}
      {eyebrow ? (
        <p className="text-xs font-medium text-primary">
          {eyebrow}
        </p>
      ) : null}
      <Heading
        id={headingId}
        className={cn(
          "font-display text-foreground text-balance",
          bare ? "text-feature" : "font-medium tracking-tight",
          !bare && (hero ? "max-w-2xl text-4xl sm:text-5xl" : "text-xl"),
        )}
      >
        {title}
      </Heading>
      <p
        className={cn(
          "max-w-xl text-muted-foreground text-pretty",
          bare ? "text-body" : hero ? "text-base sm:text-lg" : "text-sm",
        )}
      >
        {description}
      </p>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}

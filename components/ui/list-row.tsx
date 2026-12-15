import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  /** The open row is tinted and marked `aria-current`. */
  selected?: boolean;
  /** The row is a button that calls this. */
  onSelect?: () => void;
  /** The row is a link instead. With neither, the row is plain text and only `trailing` can be used. */
  href?: string;
  /** Before the title: an icon or an agent's mark. */
  leading?: ReactNode;
  /** A quieter line under the title. */
  meta?: ReactNode;
  /** After the title: a badge, a chevron, or the row's own button. It sits beside the row's control, never inside it. */
  trailing?: ReactNode;
  className?: string;
  /** The title. */
  children: ReactNode;
};

/**
 * One row of a list (an `<li>`). With `leading`, `meta`, `trailing` or `href` it is a rounded row with those slots;
 * without any it is a ListCard's edge-to-edge row, whose children lay themselves out (Quotes, Blog, Customers).
 * Slots are read by presence: pass null, not undefined, for one that is empty on some rows, or a row with no other slot
 * takes the edge-to-edge shape. A row with no `onSelect` is always the rounded one, so it never draws a dead button.
 * A press anywhere on a slotted row uses the row's link or button, except on a button or link in `trailing`.
 */
export function ListRow({ selected = false, onSelect, href, leading, meta, trailing, className, children }: Props) {
  const current = selected ? "true" : undefined;
  if (onSelect !== undefined && href === undefined && leading === undefined && meta === undefined && trailing === undefined)
    return (
      <li>
        <button
          type="button"
          aria-current={current}
          onClick={onSelect}
          className={cn(
            "flex w-full gap-2 px-5 py-3 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:py-3.5",
            selected && "bg-accent hover:bg-accent",
            className,
          )}
        >
          {children}
        </button>
      </li>
    );

  const interactive = href !== undefined || onSelect !== undefined;
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-foreground">{children}</span>
        {meta ? <span className="block text-meta text-muted-foreground">{meta}</span> : null}
      </span>
    </>
  );
  const inner = "flex min-w-0 flex-1 items-center gap-3 text-left";
  // The control's ::after covers the row, so the whole row is the target and shows the focus ring (inset: panels clip).
  const control = cn(inner, "after:absolute after:inset-0 after:rounded-control focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring");
  return (
    <li
      className={cn(
        "relative flex min-h-14 items-center gap-3 rounded-control px-3 py-2 text-sm",
        interactive && "transition-colors hover:bg-muted",
        selected && "bg-accent ring-1 ring-inset ring-control hover:bg-accent",
        className,
      )}
    >
      {href !== undefined ? (
        <Link href={href} aria-current={current} className={control}>
          {body}
        </Link>
      ) : onSelect ? (
        <button type="button" aria-current={current} onClick={onSelect} className={control}>
          {body}
        </button>
      ) : (
        <div className={inner}>{body}</div>
      )}
      {trailing ? (
        // Above the ::after, letting presses through to it except on its own buttons and links. A disabled button too, or
        // pressing it would open the row: its own rule outranks [&_button], so it needs [&_button:disabled].
        <div className={cn("relative flex shrink-0 items-center gap-2", interactive && "pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_button:disabled]:pointer-events-auto")}>{trailing}</div>
      ) : null}
    </li>
  );
}

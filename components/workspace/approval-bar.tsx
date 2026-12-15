import { cloneElement, type ReactElement, type ReactNode } from "react";

/** The way forward is 48 px tall, and 44 (Button's `md`) on phones, where several buttons share the row. Goes with size="md". */
export const APPROVAL_PRIMARY = "sm:h-12 sm:px-6";

/**
 * The row of decisions on a draft or a task. Layout only: every gate, disabled reason, confirm step and label stays with
 * the caller, whose buttons are rendered as given. In the page and for Tab the order is primary, secondary, destructive,
 * then the note.
 * `note`: why the primary is off, or what it does (an element with an id). The id is added to the primary's own
 * aria-describedby, never in its place.
 */
export function ApprovalBar({ primary, secondary, destructive, note }: { primary?: ReactElement<{ "aria-describedby"?: string }> | null; secondary?: ReactNode; destructive?: ReactNode; note?: ReactElement<{ id: string }> | null }) {
  const ids = new Set([...(primary?.props["aria-describedby"]?.split(" ") ?? []), ...(note ? [note.props.id] : [])]);
  return (
    <>
      {/* Phones: tighter, so the buttons end clear of the assistant's round button where they can. */}
      <div className="flex flex-wrap items-center gap-1.5 max-sm:[&>button]:px-4 sm:gap-2">
        {primary && ids.size ? cloneElement(primary, { "aria-describedby": [...ids].join(" ") }) : primary}
        {secondary}
        {destructive}
      </div>
      {note}
    </>
  );
}

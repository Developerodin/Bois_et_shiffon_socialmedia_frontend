import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A native checkbox shown as a chip: a 2px primary border, the accent fill and a check mark when ticked. Used for the
 * Creative tone (Library → Brand look) and the posting days (Settings → Time & scheduling). The input is sr-only and
 * the label is the hit area (44px tall); a fieldset's `disabled` reaches it.
 */
export function ToggleChip({ checked, onChange, label, className, children }: {
  checked: boolean;
  onChange: () => void;
  /** The checkbox's accessible name, when the visible text is shorter ("Monday" for "Mon"). */
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-border px-3 text-sm has-[:checked]:border-2 has-[:checked]:border-primary has-[:checked]:px-[11px] has-[:checked]:bg-accent has-[:checked]:text-primary-strong has-[:disabled]:cursor-not-allowed has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        className,
      )}
    >
      <input type="checkbox" className="sr-only" aria-label={label} checked={checked} onChange={onChange} />
      {children}
      {checked ? <Check aria-hidden="true" className="size-3.5" /> : null}
    </label>
  );
}

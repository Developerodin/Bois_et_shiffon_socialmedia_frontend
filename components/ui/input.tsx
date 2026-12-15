import * as React from "react";
import { cn } from "@/lib/utils";

// Without a max, Chrome lets a date's year take up to six digits ("202222-02-22"), which no parser accepts.
// A far-off default keeps the year at four digits; a field's own max still wins.
const YEAR_CAP: Partial<Record<string, string>> = { date: "2100-12-31", "datetime-local": "2100-12-31T23:59", month: "2100-12" };

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-control border border-control bg-transparent px-3 py-1 text-base transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm pointer-coarse:min-h-11",
          className,
        )}
        ref={ref}
        {...props}
        max={props.max ?? (type ? YEAR_CAP[type] : undefined)}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };

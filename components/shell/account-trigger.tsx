"use client";

import type { Ref } from "react";
import { ChevronUp } from "lucide-react";
import { SHELL_STROKE } from "@/components/shell/icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type AccountPerson = {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  /** The member's role name under their name. */
  roleLabel?: string | null;
};

/** The sidebar's account row: the button that opens the account menu, inside a DropdownMenu; `plain`: only its looks, before hydration (UntilHydrated). */
export function AccountTrigger({ name, email, image, roleLabel, plain = false, ref }: AccountPerson & { plain?: boolean; ref?: Ref<HTMLButtonElement> }) {
  const Button = plain ? "button" : DropdownMenuTrigger;
  const initial = (name ?? email ?? "?").trim().charAt(0).toUpperCase();
  return (
    <Button
      ref={ref}
      type="button"
      aria-haspopup="menu"
      className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-2xl py-2 text-left hover:bg-muted active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring collapsed:justify-center"
    >
      {/* A photo if the account has one; otherwise the initial on lavender (V01). */}
      <Avatar className="size-9" aria-hidden="true">
        {image ? <AvatarImage src={image} alt="" /> : null}
        <AvatarFallback className="bg-accent text-sm font-semibold text-primary-strong">{initial}</AvatarFallback>
      </Avatar>
      {/* Collapsed sidebar: the avatar alone; the name is in its tooltip. */}
      {/* Named by what it shows, then "account menu" (WCAG 2.5.3, as the business switcher); collapsed, read but not shown. */}
      <span className="min-w-0 flex-1 collapsed:sr-only">
        <span className="block truncate text-sm font-semibold text-foreground">{name ?? email}</span>
        {roleLabel ? <span className="block truncate text-xs text-muted-foreground">{roleLabel}</span> : null}
        <span className="sr-only">, account menu</span>
      </span>
      <ChevronUp className="size-4 shrink-0 text-muted-foreground collapsed:hidden" strokeWidth={SHELL_STROKE} aria-hidden="true" />
    </Button>
  );
}

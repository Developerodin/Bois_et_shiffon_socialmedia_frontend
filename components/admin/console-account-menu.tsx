"use client";

import { AccountTrigger, type AccountPerson } from "@/components/shell/account-trigger";
import { UntilHydrated } from "@/components/shell/until-hydrated";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { SignOutItem } from "@/components/workspace/sign-out-item";

/** The console's account row and its menu: who is signed in, and Sign out (there is no account page to link to). */
export function ConsoleAccountMenu({ name, email, image }: Omit<AccountPerson, "roleLabel">) {
  return (
    // A plain button until hydrated: late client code can shift Radix's useId ids, which then don't match the server's.
    <UntilHydrated fallback={<AccountTrigger name={name} email={email} image={image} plain />}>
    <DropdownMenu>
      <AccountTrigger name={name} email={email} image={image} />
      <DropdownMenuContent align="start" side="top" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate font-medium">{name ?? "Signed in"}</span>
          {email ? <span className="block truncate text-xs text-muted-foreground">{email}</span> : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <SignOutItem />
      </DropdownMenuContent>
    </DropdownMenu>
    </UntilHydrated>
  );
}

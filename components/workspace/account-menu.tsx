"use client";

import Link from "next/link";
import { AccountTrigger, type AccountPerson } from "@/components/shell/account-trigger";
import { NAV } from "@/lib/nav";
import { WorkspaceItems, type WorkspaceOption } from "@/components/shell/workspace-switcher";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { SignOutItem } from "@/components/workspace/sign-out-item";
import { DigestEmailItem } from "@/components/digest/digest-email-item";

type Props = AccountPerson & {
  /** Shows Admin. Visibility only; /admin is gated by its own layout. */
  platformAdmin?: boolean;
  /** The workspaces to switch between. */
  workspaces?: WorkspaceOption[];
  activeWorkspaceId?: string | null;
  /** The digest flag is on: offers "Email me the weekly digest". */
  digest?: boolean;
};

/** The sidebar's account row and its menu: the "more" pages (Agent log, Settings), Admin, the workspaces, sign out. */
export function AccountMenu({ name, email, image, roleLabel, platformAdmin, workspaces = [], activeWorkspaceId = null, digest = false }: Props) {
  return (
    <DropdownMenu>
      <AccountTrigger name={name} email={email} image={image} roleLabel={roleLabel} />
      <DropdownMenuContent align="start" side="top" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate font-medium">{name ?? "Signed in"}</span>
          {email && <span className="block truncate text-xs text-muted-foreground">{email}</span>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {NAV.filter((e) => e.group === "more").map((e) => (
          <DropdownMenuItem key={e.id} asChild>
            <Link href={e.href}>{e.label}</Link>
          </DropdownMenuItem>
        ))}
        {digest ? <DigestEmailItem /> : null}
        {platformAdmin ? (
          <DropdownMenuItem asChild>
            <Link href="/admin">Admin</Link>
          </DropdownMenuItem>
        ) : null}
        {workspaces.length > 1 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
            <WorkspaceItems workspaces={workspaces} activeWorkspaceId={activeWorkspaceId} />
          </>
        ) : null}
        <DropdownMenuSeparator />
        <SignOutItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

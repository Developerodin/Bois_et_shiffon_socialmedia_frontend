"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { MessageSquareWarning } from "lucide-react";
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
import { ReportProblemDialog } from "@/components/support/report-problem";
import { SignOutItem } from "@/components/workspace/sign-out-item";
import { DigestEmailItem, ProblemNoticesItem } from "@/components/digest/digest-email-item";

type Props = AccountPerson & {
  /** The workspaces to switch between. */
  workspaces?: WorkspaceOption[];
  activeWorkspaceId?: string | null;
  /** The digest flag is on: offers "Email me the weekly digest". */
  digest?: boolean;
  /** They manage connections, so the bell tells them about failing ones: offers to turn that off. */
  problemNotices?: boolean;
};

/** The sidebar's account row and its menu: the "more" pages (Agent log, Settings), the workspaces, reporting a problem, sign out. */
export function AccountMenu({ name, email, image, roleLabel, workspaces = [], activeWorkspaceId = null, digest = false, problemNotices = false }: Props) {
  const [reporting, setReporting] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <AccountTrigger ref={trigger} name={name} email={email} image={image} roleLabel={roleLabel} />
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
          {problemNotices ? <ProblemNoticesItem /> : null}
          {workspaces.length > 1 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
              <WorkspaceItems workspaces={workspaces} activeWorkspaceId={activeWorkspaceId} />
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setReporting(true)}>
            <MessageSquareWarning aria-hidden="true" /> Report a problem
          </DropdownMenuItem>
          <SignOutItem />
        </DropdownMenuContent>
      </DropdownMenu>
      <ReportProblemDialog workspaceId={activeWorkspaceId} open={reporting} onOpenChange={setReporting} returnFocus={trigger} />
    </>
  );
}

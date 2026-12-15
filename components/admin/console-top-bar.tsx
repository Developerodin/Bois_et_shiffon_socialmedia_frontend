"use client";

import type { ComponentProps } from "react";
import { usePathname } from "next/navigation";
import { ConsoleMobileNav } from "@/components/admin/console-sidebar";
import { consoleNavFor } from "@/lib/console-nav";

/**
 * The console's 72 px bar: the Menu button on small screens and the section's name. Not a breadcrumb: a page inside a
 * section has its own (PageHeader). Below 768 px the name is for screen readers only, as in the workspace's top bar.
 */
export function ConsoleTopBar({ user }: ComponentProps<typeof ConsoleMobileNav>) {
  const section = consoleNavFor(usePathname());
  return (
    <header className="sticky top-0 z-30 flex h-18 shrink-0 items-center gap-3 bg-card px-4 sm:px-6">
      <ConsoleMobileNav user={user} />
      <p className="min-w-0 truncate text-sm text-foreground max-md:sr-only">{section?.label ?? "Platform admin"}</p>
    </header>
  );
}

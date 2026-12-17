import { notFound } from "next/navigation";
import { ConsoleSidebar } from "@/components/admin/console-sidebar";
import { ConsoleTopBar } from "@/components/admin/console-top-bar";
import { PushKeeper } from "@/components/shell/push-keeper";
import { Toaster } from "@/components/ui/toast";
import { MainArea } from "@/components/workspace/main-area";
import { getShell } from "@/lib/server-fetch";

/**
 * The platform admin console's own frame, outside the workspace shell. The gate runs first, with no loading.tsx or
 * Suspense above it, so anyone but a platform admin gets a real 404, the same page as any address that doesn't exist.
 * No `metadata` here for the same reason: it would put the console's name in that 404 (pages use consoleTitle).
 */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const shell = await getShell();
  if (!shell.isPlatformAdmin) notFound();
  const { name, email, image } = shell.user;
  const user = { name, email, image };
  return (
    <div className="flex h-dvh bg-background text-foreground">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-2xl focus:bg-card focus:px-4 focus:py-3 focus:shadow-lg focus:ring-2 focus:ring-ring">Skip to content</a>
      <ConsoleSidebar user={user} openRequests={shell.openRequests} />
      <div className="flex min-w-0 flex-1 flex-col">
        <ConsoleTopBar user={user} openRequests={shell.openRequests} />
        <MainArea>
          {/* Fills the window beside the sidebar up to a 1920 px one; wider than that, the column stops growing and centres. */}
          <div className="mx-auto flex max-w-[104rem] min-w-0 flex-col gap-6">{children}</div>
        </MainArea>
      </div>
      <Toaster />
      <PushKeeper userId={shell.user.id} />
    </div>
  );
}

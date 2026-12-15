import { notFound } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { Toaster } from "@/components/ui/toast";
import { MainArea } from "@/components/workspace/main-area";
import { getShell } from "@/lib/server-fetch";

/**
 * The platform admin console's own frame, outside the workspace shell. The gate runs first, with no loading.tsx or
 * Suspense above it, so anyone but a platform admin gets a real 404, the same page as any address that doesn't exist.
 * No `metadata` here for the same reason: it would put the console's name in that 404.
 */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  if (!(await getShell()).isPlatformAdmin) notFound();
  return (
    <div className="flex h-dvh bg-background text-foreground">
      <div className="flex min-w-0 flex-1 flex-col">
        <MainArea>
          <div className="mx-auto grid max-w-[96rem] gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6 lg:py-2">
            <aside className="lg:border-r lg:border-border lg:pr-4">
              <AdminNav />
            </aside>
            <div className="flex min-w-0 flex-col gap-6">{children}</div>
          </div>
        </MainArea>
      </div>
      <Toaster />
    </div>
  );
}

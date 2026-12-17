import type { AdminWorkspaceHeader } from "@/shared";
import { workspaceTabs } from "@/components/admin/page-words";
import { TabLinks } from "@/components/admin/tab-links";
import { day } from "@/components/admin/ui";
import { PageHeader } from "@/components/ui/page-header";
import { api, serverFetch } from "@/lib/server-fetch";

/**
 * One workspace's pages share this header and tab row. The Server records the visit in the workspace's audit log when
 * it answers this read (at most once per admin in 10 minutes).
 */
export default async function AdminWorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const ws = await serverFetch<AdminWorkspaceHeader>(api`/api/v1/admin/workspaces/${workspaceId}/header`);
  const base = `/admin/workspaces/${workspaceId}`;

  return (
    <>
      <PageHeader title={ws.name} crumbs={[{ href: "/admin/workspaces", label: "Workspaces" }, { label: ws.name }]}>
        {ws.owner?.email ?? "No owner"} · since {day(ws.createdAt)} · this visit is recorded in the workspace’s audit log.
      </PageHeader>
      <div className="-mt-4 flex flex-col gap-6">
        <TabLinks
          label="Workspace"
          tabs={workspaceTabs(base, ws._count)}
        />
        {children}
      </div>
    </>
  );
}

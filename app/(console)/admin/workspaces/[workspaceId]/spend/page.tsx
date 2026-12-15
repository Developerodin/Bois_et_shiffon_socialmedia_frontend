import { SpendView, type SpendQuery } from "@/components/admin/spend-view";
import { consoleTitle } from "@/lib/console-title";

export const generateMetadata = consoleTitle("Usage & Spend · Workspace · Platform admin");

export default async function AdminWorkspaceSpend({ params, searchParams }: { params: Promise<{ workspaceId: string }>; searchParams: Promise<SpendQuery> }) {
  const [{ workspaceId }, query] = await Promise.all([params, searchParams]);
  return <SpendView path={`/admin/workspaces/${workspaceId}/spend`} query={query} workspaceId={workspaceId} />;
}

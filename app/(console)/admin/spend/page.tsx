import { SpendView, type SpendQuery } from "@/components/admin/spend-view";
import { PageHeader } from "@/components/ui/page-header";
import { consoleTitle } from "@/lib/console-title";

export const generateMetadata = consoleTitle("Usage & Spend · Platform admin");

export default async function AdminSpend({ searchParams }: { searchParams: Promise<SpendQuery> }) {
  return (
    <>
      <PageHeader eyebrow="Platform admin" title="Usage & Spend">
        What the platform costs, at list price, and the credits workspaces were given and used.
      </PageHeader>
      <SpendView path="/admin/spend" query={await searchParams} />
    </>
  );
}

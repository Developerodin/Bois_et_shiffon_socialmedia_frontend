import { SpendView } from "@/components/admin/spend-view";
import { PageHeader } from "@/components/ui/page-header";
import { consoleTitle } from "@/lib/console-title";

export const generateMetadata = consoleTitle("Usage & Spend · Platform admin");

export default async function AdminSpend({ searchParams }: { searchParams: Promise<{ days?: string; tests?: string }> }) {
  return (
    <>
      <PageHeader eyebrow="Platform admin" title="Usage & Spend">
        What the platform costs, at list price: AI calls and other paid APIs, by day, workspace, model, tier, task and API.
      </PageHeader>
      <SpendView path="/admin/spend" query={await searchParams} />
    </>
  );
}

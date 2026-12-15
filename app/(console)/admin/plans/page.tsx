import { CreditCard } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export const metadata = { title: "Plans & Billing · Platform admin" };

export default function AdminPlans() {
  return (
    <>
      <PageHeader eyebrow="Platform admin" title="Plans & Billing" />
      <EmptyState icon={CreditCard} title="Coming soon" description="You’ll see and change each workspace’s plan here." />
    </>
  );
}

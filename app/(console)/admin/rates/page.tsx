import { CurrencyRates } from "@/components/admin/currency-rates";
import { PageHeader } from "@/components/ui/page-header";
import { consoleTitle } from "@/lib/console-title";

export const generateMetadata = consoleTitle("Currency rates · Platform admin");

/** The euro rates the ads report converts with (owner 2026-12-14). The admin layout 404s anyone else; so does the API. */
export default function AdminRates() {
  return (
    <>
      <PageHeader eyebrow="Platform admin" title="Currency rates">
        The ads report shows every amount in euros, each day at the rate set here for it.
      </PageHeader>
      <CurrencyRates />
    </>
  );
}
